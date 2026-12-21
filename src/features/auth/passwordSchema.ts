import { z } from 'zod'

/** At least 12 characters, typed twice. */
export const newPasswordSchema = z
  .object({
    password: z.string().min(12, 'Use at least 12 characters'),
    confirm: z.string().min(1, 'Type the password again'),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords do not match' })
export type NewPasswordForm = z.infer<typeof newPasswordSchema>
