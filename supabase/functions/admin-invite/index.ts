import { createClient } from 'npm:@supabase/supabase-js@2'

const DEFAULT_SITE_URL = 'https://sujithsiddu249-create.github.io/Meal-Register/'
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

Deno.serve(async (request) => {
  try {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

    const authorization = request.headers.get('Authorization')
    if (!authorization?.startsWith('Bearer ')) return json({ error: 'Sign in as an administrator first.' }, 401)

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const siteUrl = Deno.env.get('SITE_URL')?.trim() || DEFAULT_SITE_URL
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      const missingSettings = [
        !supabaseUrl && 'SUPABASE_URL',
        !anonKey && 'SUPABASE_ANON_KEY',
        !serviceRoleKey && 'SUPABASE_SERVICE_ROLE_KEY',
      ].filter(Boolean)
      return json({ error: `The invitation service is missing Edge Function setting(s): ${missingSettings.join(', ')}. Check the function secrets in Supabase.` }, 500)
    }

    let email: string
    let displayName: string
    let role: 'admin' | 'staff'
    try {
      const body = await request.json()
      email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      displayName = typeof body.display_name === 'string' ? body.display_name.trim() : ''
      role = body.role === undefined ? 'staff' : body.role
    } catch {
      return json({ error: 'Enter a valid email address.' }, 400)
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: 'Enter a valid email address.' }, 400)
    }
    if (displayName.length > 80) return json({ error: 'Profile names can be up to 80 characters.' }, 400)
    if (role !== 'admin' && role !== 'staff') return json({ error: 'Choose either staff or administrator access.' }, 400)

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: { user: caller }, error: callerError } = await callerClient.auth.getUser()
    if (callerError || !caller) return json({ error: 'Your session is invalid. Sign in again.' }, 401)

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: membership, error: membershipError } = await adminClient
      .from('meal_register_users')
      .select('role')
      .eq('user_id', caller.id)
      .maybeSingle()
    if (membershipError) return json({ error: `Could not verify administrator access: ${membershipError.message}` }, 500)
    if (membership?.role !== 'admin') return json({ error: 'Only an administrator can invite users.' }, 403)

    const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
      redirectTo: siteUrl,
    })

    // Supabase may return no data when inviteUserByEmail reports that the
    // address already belongs to an Auth user. In that case, look up the
    // existing account below instead of dereferencing null here.
    let invitedUser = invited?.user ?? null
    let alreadyRegistered = false
    if (inviteError || !invitedUser) {
      // Allow the admin to add an existing Auth account to this register too.
      const { data: users, error: listError } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 })
      if (listError) return json({ error: inviteError?.message || 'Could not look up the account.' }, 400)
      invitedUser = users.users.find((candidate) => candidate.email?.toLowerCase() === email) ?? null
      if (!invitedUser) return json({ error: inviteError?.message || 'Could not invite this email address.' }, 400)
      alreadyRegistered = true
    }

    const { data: currentMembership, error: currentMembershipError } = await adminClient
      .from('meal_register_users')
      .select('role,active')
      .eq('user_id', invitedUser.id)
      .maybeSingle()
    if (currentMembershipError) return json({ error: 'Could not verify the account membership.' }, 500)
    if (currentMembership?.role === 'admin' && role === 'staff') {
      return json({ error: 'This account is already an administrator. It was not changed.' }, 409)
    }
    if (currentMembership?.role === role && currentMembership.active) {
      return json({ message: `${email} already has ${role === 'admin' ? 'administrator' : 'staff'} access.` })
    }

    const { error: roleError } = await adminClient.from('meal_register_users').upsert({
      user_id: invitedUser.id,
      role,
      invited_by: caller.id,
      email,
      display_name: displayName || email.split('@')[0],
      active: true,
      permissions: {
        modules: { dashboard: true, entries: true, reports: true, dropdowns: false, team: false },
        actions: { view: true, create: true, edit: true, delete: false, export: false, manage: false },
      },
    })
    if (roleError) return json({ error: `The account was created, but register access could not be assigned: ${roleError.message}` }, 500)

    return json({
      message: alreadyRegistered
        ? `${email} already has a Supabase account and has been added as ${role === 'admin' ? 'an administrator' : 'staff'}.`
        : `Invitation sent to ${email} with ${role === 'admin' ? 'administrator' : 'staff'} access. They can accept it and sign in to the register.`,
    })
  } catch (error) {
    console.error('admin-invite unexpected failure:', error)
    return json({ error: 'The invitation service encountered an unexpected error. Check its Supabase Edge Function logs.' }, 500)
  }
})

