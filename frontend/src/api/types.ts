import type { components } from './schema'

type Schemas = components['schemas']

export type UserOut = Schemas['UserOut']
export type UserRole = Schemas['UserRole']
export type AuthOut = Schemas['AuthOut']
export type LoginIn = Schemas['LoginIn']
export type RegisterIn = Schemas['RegisterIn']
export type MeUpdate = Schemas['MeUpdate']
export type RestaurantCard = Schemas['RestaurantCard']
export type RestaurantDetail = Schemas['RestaurantDetail']
export type DishOut = Schemas['DishOut']
export type RestaurantPage = Schemas['Page_RestaurantCard_']
export type ManagerRestaurant = Schemas['ManagerRestaurant']
export type RestaurantUpdate = Schemas['RestaurantUpdate']
export type DishCreate = Schemas['DishCreate']
export type DishUpdate = Schemas['DishUpdate']
