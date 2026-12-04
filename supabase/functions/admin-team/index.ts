import { createClient } from 'npm:@supabase/supabase-js@2'

const OWNER_ID = 'e74c1f48-4b93-4866-b3c1-813eb71c5bcf'
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})

const modules = ['dashboard', 'entries', 'reports', 'dropdowns', 'team'] as const
const actions = ['view', 'create', 'edit', 'delete', 'export', 'manage'] as const
type Permissions = {
  modules: Record<(typeof modules)[number], boolean>
  actions: Record<(typeof actions)[number], boolean>
}

function validPermissions(value: unknown): value is Permissions {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  if (!candidate.modules || typeof candidate.modules !== 'object' || !candidate.actions || typeof candidate.actions !== 'object') return false
  const moduleValues = candidate.modules as Record<string, unknown>
  const actionValues = candidate.actions as Record<string, unknown>
  return modules.every((key) => typeof moduleValues[key] === 'boolean')
    && actions.every((key) => typeof actionValues[key] === 'boolean')
}

Deno.serve(async (request) => {
  try {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

    const authorization = request.headers.get('Authorization')
    if (!authorization?.startsWith('Bearer ')) return json({ error: 'Sign in as an administrator first.' }, 401)
    const url = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !anonKey || !serviceRoleKey) return json({ error: 'The team service is not configured.' }, 500)

    let body: Record<string, unknown>
    try {
      body = await request.json()
    } catch {
      return json({ error: 'Invalid request body.' }, 400)
    }
    const action = body.action
    const userId = typeof body.user_id === 'string' ? body.user_id : ''
    if (!['update', 'remove', 'delete'].includes(String(action)) || !userId) return json({ error: 'Choose a valid staff account.' }, 400)

    const callerClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: { user: caller }, error: authError } = await callerClient.auth.getUser()
    if (authError || !caller) return json({ error: 'Your session is invalid. Sign in again.' }, 401)

    const adminClient = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: admin, error: adminError } = await adminClient
      .from('meal_register_users').select('role').eq('user_id', caller.id).maybeSingle()
    if (adminError) return json({ error: 'Could not verify administrator access.' }, 500)
    if (admin?.role !== 'admin') return json({ error: 'Only an administrator can manage staff access.' }, 403)
    if (userId === OWNER_ID || userId === caller.id) return json({ error: 'The owner account and your own account cannot be disabled or removed here.' }, 403)

    const { data: member, error: memberError } = await adminClient
      .from('meal_register_users').select('role').eq('user_id', userId).maybeSingle()
    if (memberError) return json({ error: 'Could not find that team profile.' }, 500)
    if (!member) return json({ error: 'That team profile no longer exists.' }, 404)
    if (member.role !== 'staff') return json({ error: 'Administrator profiles are always enabled and cannot be removed here.' }, 403)

    if (action === 'delete') {
      const { error } = await adminClient.auth.admin.deleteUser(userId)
      if (error) return json({ error: `Could not delete the staff account: ${error.message}` }, 500)
      return json({ message: 'Staff account deleted. Its meal records were kept.' })
    }
    if (action === 'remove') {
      const { error } = await adminClient.from('meal_register_users').delete().eq('user_id', userId)
      if (error) return json({ error: 'Could not remove register access.' }, 500)
      return json({ message: 'Register access removed. The Supabase Auth account and meal records were kept.' })
    }

    const name = typeof body.display_name === 'string' ? body.display_name.trim() : ''
    const active = body.active
    const permissions = body.permissions
    if (!name || name.length > 80) return json({ error: 'Enter a profile name from 1 to 80 characters.' }, 400)
    if (typeof active !== 'boolean') return json({ error: 'Choose whether this account is active.' }, 400)
    if (!validPermissions(permissions)) return json({ error: 'The permission settings are incomplete.' }, 400)
    if ((permissions.actions.edit || permissions.actions.delete)
      && (!permissions.modules.entries || !permissions.actions.view)) {
      return json({ error: 'Editing or deleting entries also requires Entries and View access.' }, 400)
    }
    if (permissions.actions.export && (!permissions.modules.reports || !permissions.actions.view)) {
      return json({ error: 'Export access also requires Reports and View access.' }, 400)
    }
    if (permissions.modules.team) return json({ error: 'Team access is reserved for administrators.' }, 400)

    const { error } = await adminClient.from('meal_register_users').update({
      display_name: name,
      active,
      permissions,
    }).eq('user_id', userId)
    if (error) return json({ error: `Could not save team access: ${error.message}` }, 500)
    return json({ message: `${name}'s profile was updated.` })
  } catch (error) {
    console.error('admin-team unexpected failure:', error)
    return json({ error: 'The team service encountered an unexpected error. Check its Supabase Edge Function logs.' }, 500)
  }
})
