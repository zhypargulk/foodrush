// First match wins: specific dishes before broad categories
const rules: [RegExp, string][] = [
  [/бургер|burger/i, '🍔'],
  [/пицц|pizza|итальян/i, '🍕'],
  [/паст|спагет|карбонар/i, '🍝'],
  [/ролл|суш|японск/i, '🍣'],
  [/фо\b|лапш|вьетнам/i, '🍜'],
  [/суп/i, '🍲'],
  [/карри|тикка|панир|индийск/i, '🍛'],
  [/наан|лепёш|хлеб/i, '🫓'],
  [/салат|боул|вегет/i, '🥗'],
  [/фри|картоф/i, '🍟'],
  [/хот-дог/i, '🌭'],
  [/тирамису|торт|десерт/i, '🍰'],
  [/кофе/i, '☕'],
  [/лимонад|ласси|смузи|шейк|сок|напит/i, '🥤'],
  [/американ/i, '🍔'],
]

export function foodEmoji(text: string): string {
  return rules.find(([pattern]) => pattern.test(text))?.[1] ?? '🍽️'
}
