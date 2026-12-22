import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import { isLoginConfigured, isAuthenticated, login } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function LoginPage() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const configured = isLoginConfigured()
  const authed = isAuthenticated()

  useEffect(() => {
    if (authed) navigate({ to: '/', replace: true })
  }, [authed, navigate])

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!configured) {
      toast.error(
        'Login belum dikonfigurasi. Set VITE_LOGIN_USERNAME dan VITE_LOGIN_PASSWORD di environment.'
      )
      return
    }
    if (login(username, password)) {
      navigate({ to: '/', replace: true })
    } else {
      toast.error('Username atau password salah.')
    }
  }

  return (
    <div className='flex min-h-svh w-full bg-white dark:bg-background'>
      <div className='relative grid w-full flex-1 grid-cols-1 content-center overflow-hidden bg-white dark:bg-background lg:grid-cols-[42%_58%] lg:content-stretch'>
        {/* blob ungu di pojok kiri bawah, seperti referensi */}
        <div
          aria-hidden='true'
          className='pointer-events-none absolute -bottom-32 -left-24 z-0 hidden size-56 rounded-[46%] bg-[#454aa8] sm:block'
        />
        <div
          aria-hidden='true'
          className='pointer-events-none absolute -bottom-40 -left-8 z-0 hidden size-56 rounded-[48%] bg-[#454aa8] sm:block'
        />

        {/* form */}
        <section className='relative z-10 order-2 mx-auto flex w-full max-w-sm flex-col justify-center px-6 py-4 lg:order-1 lg:pr-4'>
          <h1 className='text-3xl font-extrabold tracking-tight text-[#1d2060] dark:text-white'>
            Login
          </h1>
          <p className='mt-1 text-sm text-[#8b8aa5] dark:text-muted-foreground'>
            Enter your credentials to access your account
          </p>

          <form onSubmit={handleSubmit} className='mt-5 grid gap-3'>
            <div className='grid gap-1.5'>
              <Label
                htmlFor='login-username'
                className='text-sm font-medium text-[#1d2060] dark:text-white'
              >
                Username
              </Label>
              <Input
                id='login-username'
                autoComplete='username'
                placeholder='Enter your username'
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className='h-10 rounded-full border-[#c9c3ea] bg-white dark:border-border dark:bg-card dark:focus-visible:border-ring px-5 text-sm text-foreground shadow-none placeholder:text-[#9a97b3] focus-visible:border-[#23235e] focus-visible:ring-[#23235e]/15'
              />
            </div>
            <div className='grid gap-1.5'>
              <Label
                htmlFor='login-password'
                className='text-sm font-medium text-[#1d2060] dark:text-white'
              >
                Password
              </Label>
              <div className='relative'>
                <Input
                  id='login-password'
                  type={showPassword ? 'text' : 'password'}
                  autoComplete='current-password'
                  placeholder='Enter your password'
                  className='h-10 rounded-full border-[#c9c3ea] bg-white dark:border-border dark:bg-card dark:focus-visible:border-ring px-5 pr-12 text-sm text-foreground shadow-none placeholder:text-[#9a97b3] focus-visible:border-[#23235e] focus-visible:ring-[#23235e]/15'
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type='button'
                  onClick={() => setShowPassword((v) => !v)}
                  className='absolute top-1/2 right-4 -translate-y-1/2 text-[#8b8aa5] dark:text-muted-foreground transition-colors hover:text-[#1d2060] dark:hover:text-white'
                  aria-label={
                    showPassword ? 'Sembunyikan password' : 'Tampilkan password'
                  }
                >
                  {showPassword ? (
                    <EyeOff className='size-4' />
                  ) : (
                    <Eye className='size-4' />
                  )}
                </button>
              </div>
            </div>
            <Button
              type='submit'
              className='mt-1 h-10 w-full rounded-full bg-[#232361] text-sm font-medium text-white hover:bg-[#2c2f78] dark:bg-[#454aa8] dark:hover:bg-[#565bc0]'
            >
              Login
            </Button>
          </form>
        </section>

        {/* ilustrasi */}
        <section className='relative z-10 order-1 flex items-center justify-center px-6 pt-4 lg:order-2 lg:p-6 [@media(max-height:520px)]:max-lg:hidden'>
          <img
            src='/login-illustration.png'
            alt='Ilustrasi dompet, koin, dan transfer melalui ponsel'
            className='max-h-[22svh] w-auto max-w-full object-contain lg:max-h-[min(80svh,460px)]'
          />
        </section>
      </div>
    </div>
  )
}
