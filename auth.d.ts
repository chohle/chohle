declare module '#auth-utils' {
  interface User {
    id: number
    username: string
    name: string
    role: 'admin' | 'member' | 'accountant'
    locale: string
    needs2fa?: boolean
  }
}

export {}
