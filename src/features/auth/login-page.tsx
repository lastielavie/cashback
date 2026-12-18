import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import { isLoginConfigured, isAuthenticated, login } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function LoginPage() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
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
    <div className='flex min-h-svh items-center justify-center bg-background p-4'>
      <Card className='w-full max-w-sm'>
        <CardHeader>
          <CardTitle>Masuk</CardTitle>
          <CardDescription>
            Masuk dengan username dan password yang disimpan di environment
            (Vercel)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className='grid gap-4'>
            <div className='grid gap-2'>
              <Label htmlFor='login-username'>Username</Label>
              <Input
                id='login-username'
                autoComplete='username'
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div className='grid gap-2'>
              <Label htmlFor='login-password'>Password</Label>
              <Input
                id='login-password'
                type='password'
                autoComplete='current-password'
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button type='submit'>Masuk</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
