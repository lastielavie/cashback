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
    <div className='flex min-h-svh w-full bg-gradient-to-br from-[#8fd3bb] via-[#a9dfc9] to-[#c9ecdd] p-3 sm:p-5 lg:p-7'>
      <div className='relative mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 overflow-hidden rounded-[28px] bg-white shadow-xl shadow-[#1d2060]/10 lg:grid-cols-[42%_58%]'>
        {/* blob ungu di pojok kiri bawah, seperti referensi */}
        <div
          aria-hidden='true'
          className='pointer-events-none absolute -bottom-28 -left-20 z-0 hidden size-72 rounded-[46%] bg-[#454aa8] sm:block'
        />
        <div
          aria-hidden='true'
          className='pointer-events-none absolute -bottom-36 -left-4 z-0 hidden size-72 rounded-[48%] bg-[#454aa8] sm:block'
        />

        {/* form */}
        <section className='relative z-10 order-2 flex flex-col justify-center px-6 py-10 sm:px-12 sm:py-14 lg:order-1 lg:py-16 lg:pr-4 lg:pl-16'>
          <h1 className='text-5xl font-extrabold tracking-tight text-[#1d2060]'>
            Login
          </h1>
          <p className='mt-2 text-sm text-[#8b8aa5]'>
            Enter your credentials to access your account
          </p>

          <form onSubmit={handleSubmit} className='mt-10 grid gap-5'>
            <div className='grid gap-2'>
              <Label
                htmlFor='login-username'
                className='text-sm font-medium text-[#1d2060]'
              >
                Username
              </Label>
              <Input
                id='login-username'
                autoComplete='username'
                placeholder='Enter your username'
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className='h-12 rounded-full border-[#c9c3ea] bg-white px-5 text-sm text-foreground shadow-none placeholder:text-[#9a97b3] focus-visible:border-[#23235e] focus-visible:ring-[#23235e]/15'
              />
            </div>
            <div className='grid gap-2'>
              <Label
                htmlFor='login-password'
                className='text-sm font-medium text-[#1d2060]'
              >
                Password
              </Label>
              <div className='relative'>
                <Input
                  id='login-password'
                  type={showPassword ? 'text' : 'password'}
                  autoComplete='current-password'
                  placeholder='Enter your password'
                  className='h-12 rounded-full border-[#c9c3ea] bg-white px-5 pr-12 text-sm text-foreground shadow-none placeholder:text-[#9a97b3] focus-visible:border-[#23235e] focus-visible:ring-[#23235e]/15'
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type='button'
                  onClick={() => setShowPassword((v) => !v)}
                  className='absolute top-1/2 right-4 -translate-y-1/2 text-[#8b8aa5] transition-colors hover:text-[#1d2060]'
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
              className='mt-2 h-12 w-full rounded-full bg-[#232361] text-base font-medium text-white hover:bg-[#2c2f78]'
            >
              Login
            </Button>
          </form>
        </section>

        {/* ilustrasi */}
        <section className='relative z-10 order-1 flex items-center justify-center px-6 pt-8 lg:order-2 lg:p-10 lg:pt-10'>
          <img
            src='/login-illustration.png'
            alt='Ilustrasi dompet, koin, dan transfer melalui ponsel'
            className='max-h-60 w-auto max-w-full object-contain sm:max-h-72 lg:max-h-[560px]'
          />
        </section>
      </div>
    </div>
  )
}
