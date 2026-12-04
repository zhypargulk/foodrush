import type { components } from './schema'

type Schemas = components['schemas']

export type UserOut = Schemas['UserOut']
export type UserRole = Schemas['UserRole']
export type AuthOut = Schemas['AuthOut']
export type LoginIn = Schemas['LoginIn']
export type RegisterIn = Schemas['RegisterIn']
export type MeUpdate = Schemas['MeUpdate']
