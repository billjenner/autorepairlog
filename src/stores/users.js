import { defineStore, acceptHMRUpdate } from 'pinia'
import { createRegistrationClient, supabase } from '../lib/supabase'
import { useProfileStore } from './profile'
import { isConnectionError } from '../utils/connection'

const CURRENT_USER_STORAGE_KEY = 'autorepairlog.currentUser'
const USERS_LOGGED_IN_FUNCTION = 'users-logged-in'
const appUrl = import.meta.env.VITE_APP_URL

function normalizeEmail(email) {
  return String(email || '')
    .trim()
    .toLowerCase()
}

function getPersistedCurrentUser() {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    const storedUser = window.localStorage.getItem(CURRENT_USER_STORAGE_KEY)
    return storedUser ? JSON.parse(storedUser) : null
  } catch {
    return null
  }
}

function persistCurrentUser(user) {
  if (typeof window === 'undefined') {
    return
  }

  try {
    if (user) {
      window.localStorage.setItem(CURRENT_USER_STORAGE_KEY, JSON.stringify(user))
    } else {
      window.localStorage.removeItem(CURRENT_USER_STORAGE_KEY)
    }
  } catch {
    // Ignore storage failures and keep the in-memory session active.
  }
}

function formatAuthUser(authUser) {
  if (!authUser) {
    return null
  }

  const id = authUser.id

  return {
    id,
    user_id: id,
    email: authUser.email || '',
    created_at: authUser.created_at,
    user_metadata: authUser.user_metadata || {},
  }
}

export const useUsersStore = defineStore('Users', {
  state: () => ({
    users: [],
    currentUser: getPersistedCurrentUser(),
    answers: [],
    error: null,
    isOffline: false,
    offlineAttempts: 0,
    loginChecksPending: false,
  }),

  actions: {
    async registerUser(email, password, profile = {}) {
      this.error = null

      const registrationClient = createRegistrationClient()
      if (!registrationClient) {
        this.error = 'Supabase client is not configured.'
        return null
      }

      const normalizedEmail = normalizeEmail(email)

      let signUpData
      try {
        const { data, error } = await registrationClient.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            data: {
              fname: profile.fname || '',
              lname: profile.lname || '',
            },
          },
        })
        if (error) {
          this.error = error.message
          return null
        }
        signUpData = data
      } catch (error) {
        this.error = error?.message || 'Unable to complete user registration.'
        return null
      }

      const authUser = signUpData?.user
      if (!authUser) {
        this.error = 'Unable to complete user registration.'
        return null
      }

      // Supabase returns a user object with no identities (and no session) when the
      // email is already registered, to avoid leaking account existence.
      if (Array.isArray(authUser.identities) && authUser.identities.length === 0) {
        this.error = 'An account with that email already exists.'
        return null
      }

      if (!signUpData.session) {
        this.error = 'Account created. Please check your email to confirm before logging in.'
        return null
      }

      const savedUser = formatAuthUser(authUser)
      const profileStore = useProfileStore()
      let profileError = null
      try {
        const savedProfile = await profileStore.saveProfile(
          savedUser.user_id,
          { ...profile, email: savedUser.email || normalizedEmail },
          { client: registrationClient, updateCurrent: false },
        )
        if (!savedProfile) profileError = profileStore.error || 'Unable to save profile.'
      } catch (error) {
        profileError = error?.message || 'Unable to save profile.'
      }

      let signOutError = null
      try {
        const { error } = await registrationClient.auth.signOut({ scope: 'local' })
        if (error) signOutError = error.message
      } catch (error) {
        signOutError = error?.message || 'Unable to end temporary session.'
      }

      if (profileError || signOutError) {
        this.error = [
          'Account created.',
          profileError && `Profile could not be saved: ${profileError}`,
          signOutError && `Temporary session could not be ended: ${signOutError}`,
          'Please sign in to continue.',
        ]
          .filter(Boolean)
          .join(' ')
        return null
      }
      return savedUser
    },

    async recoverPassword(email) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return null
      }

      const normalizedEmail = normalizeEmail(email)

      const redirectTo = import.meta.env.PROD
        ? `${appUrl}/reset-password`
        : `${window.location.origin}/reset-password`

      // debug
      //console.log('[recoverPassword] redirectTo:', redirectTo)
      //console.log('[recoverPassword] appUrl:', appUrl)
      //console.log('[recoverPassword] window.location.origin:', window.location.origin)
      //console.log('[recoverPassword] import.meta.env.PROD:', import.meta.env.PROD)

      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo,
      })

      if (error) {
        this.error = error.message
        return null
      }

      return {
        email: normalizedEmail,
      }
    },

    async loginUser(email, password) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        this.isOffline = false
        return null
      }

      try {
        const normalizedEmail = normalizeEmail(email)
        const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        })

        if (signInError) {
          this.error = signInError.message
          this.isOffline = isConnectionError(signInError)
          return null
        }

        const authUser = signInData?.user
        if (!authUser) {
          this.error = 'No account found for that email.'
          return null
        }

        const savedUser = formatAuthUser(authUser)
        this.currentUser = savedUser
        this.users = this.users.filter((u) => u.email !== normalizedEmail)
        this.users.push(savedUser)
        persistCurrentUser(savedUser)
        this.isOffline = false
        await this.syncLoggedInSession(normalizedEmail, true)

        const { error: lastLoginError } = await supabase
          .from('profile')
          .update({ last_logged_in: new Date().toISOString() })
          .eq('user_id', authUser.id)
        if (lastLoginError) {
          console.error('[loginUser] last_logged_in update failed:', lastLoginError.message)
        }

        this.loginChecksPending = true
        return savedUser
      } catch (error) {
        this.error = isConnectionError(error) ? 'Unable to connect to Supabase.' : error?.message
        this.isOffline = isConnectionError(error)
        return null
      }
    },

    // Validates the local login state against Supabase's own session record,
    // rather than trusting whatever was persisted in localStorage.
    async restoreSessionFromAuth() {
      if (!supabase) {
        return null
      }

      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession()

        if (error || !session?.user) {
          return null
        }

        const savedUser = formatAuthUser(session.user)
        this.currentUser = savedUser
        this.users = this.users.filter((u) => u.email !== savedUser.email)
        this.users.push(savedUser)
        persistCurrentUser(savedUser)
        return savedUser
      } catch {
        // Unable to confirm the session (e.g. offline) - leave existing
        // local state untouched rather than logging the user out.
        return null
      }
    },

    // Restores a session reported by the service worker's cached login status
    // (the source of truth), used when local state was lost but the SW still
    // considers the user logged in.
    restoreCurrentUser(user) {
      if (!user) {
        return
      }

      this.currentUser = user
      this.users = this.users.filter((u) => u.email !== user.email)
      this.users.push(user)
      persistCurrentUser(user)
    },

    // Returns false only when Supabase confirms there is no valid session;
    // connection failures return true so offline use is not logged out.
    async hasValidSession() {
      if (!supabase) {
        return true
      }

      try {
        const { data, error } = await supabase.auth.getUser()

        if (data?.user) {
          return true
        }

        if (!error) {
          return false
        }

        const status = Number(error.status)
        return !(
          error.name === 'AuthSessionMissingError' ||
          (status >= 400 && status < 500)
        )
      } catch {
        return true
      }
    },

    async logoutUser() {
      if (supabase) {
        let { error } = await supabase.auth.signOut()
        if (error) {
          this.error = error.message
          return null
        }
      }
      await this.clearCurrentUser()
    },

    async getUserByEmail(email) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return null
      }

      const normalizedEmail = normalizeEmail(email)
      if (!normalizedEmail) {
        return null
      }

      const {
        data: { user },
        error,
      } = await supabase.auth.getUser()

      if (error || !user) {
        if (error) this.error = error.message
        return null
      }

      if (user.email && normalizeEmail(user.email) === normalizedEmail) {
        return formatAuthUser(user)
      }

      return null
    },

    async syncLoggedInSession(email, isLoggedIn) {
      if (!supabase) {
        return false
      }

      const normalizedEmail = normalizeEmail(email)
      if (!normalizedEmail) {
        return false
      }

      try {
        const { data, error } = await supabase.functions.invoke(USERS_LOGGED_IN_FUNCTION, {
          body: {
            action: isLoggedIn ? 'login' : 'logout',
            email: normalizedEmail,
          },
        })

        if (error) {
          console.error('[users-logged-in] sync failed:', error.message, data)
        }

        return !error
      } catch (error) {
        console.error('[users-logged-in] sync failed:', error?.message)
        return false
      }
    },

    async loadUsers() {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        this.isOffline = true
        return []
      }

      try {
        // Admins can read every row via the "Admins can view all profiles" RLS policy.
        const { data, error } = await supabase
          .from('profile')
          .select(
            'profile_id, user_id, fname, lname, admin_level, is_active, email, last_logged_in, created_at',
          )
          .order('created_at', { ascending: false })

        if (error) {
          this.error = error.message
          this.isOffline = isConnectionError(error)
          return []
        }

        this.isOffline = false
        this.users = data || []
        return this.users
      } catch (error) {
        this.error = error?.message || 'Unable to connect to Supabase.'
        this.isOffline = true
        return []
      }
    },

    async updateUserAdminSettings(userId, { admin_level, is_active }) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        this.isOffline = true
        return null
      }

      try {
        const { data, error } = await supabase
          .from('profile')
          .update({ admin_level: Number(admin_level) || 0, is_active: Boolean(is_active) })
          .eq('user_id', userId)
          .select(
            'profile_id, user_id, fname, lname, admin_level, is_active, email, last_logged_in, created_at',
          )
          .maybeSingle()

        if (error) {
          this.error = error.message
          this.isOffline = isConnectionError(error)
          return null
        }

        if (!data) {
          this.error = 'Update was not permitted or the user no longer exists.'
          return null
        }

        this.isOffline = false
        this.users = this.users.map((u) => (u.user_id === userId ? data : u))
        return data
      } catch (error) {
        this.error = error?.message || 'Unable to connect to Supabase.'
        this.isOffline = isConnectionError(error)
        return null
      }
    },

    async clearCurrentUser() {
      const currentEmail = this.currentUser?.email
      if (currentEmail) {
        await this.syncLoggedInSession(currentEmail, false)
      }

      this.currentUser = null
      this.loginChecksPending = false
      persistCurrentUser(null)
    },
  },
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useUsersStore, import.meta.hot))
}
