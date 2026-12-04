import { HttpError } from '../http/http-error.js'

export function loginInput(body) {
  return {
    username: typeof body.username === 'string' ? body.username : '',
    password: typeof body.password === 'string' ? body.password : '',
  }
}

export function registrationInput(body) {
  const credentials = loginInput(body)
  if (!/^[a-z]{1,16}$/.test(credentials.username)) {
    throw new HttpError(400, 'Логин должен содержать от 1 до 16 строчных английских букв.')
  }
  if (!/^[A-Za-z0-9]{16,32}$/.test(credentials.password)) {
    throw new HttpError(400, 'Пароль должен содержать от 16 до 32 английских букв или цифр.')
  }
  return credentials
}

export function sessionDto(user) {
  return { user: user ? { id: user.id, username: user.username } : null }
}
