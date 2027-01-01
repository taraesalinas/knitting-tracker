import type { Yarn } from './db'

/** Yarn weights from finest to heaviest, as Ravelry names them. */
export const WEIGHTS = ['Thread', 'Cobweb', 'Lace', 'Light Fingering', 'Fingering', 'Sport', 'DK', 'Worsted', 'Aran', 'Bulky', 'Super Bulky', 'Jumbo']
export const COLOR_FAMILIES = ['Red', 'Pink', 'Orange', 'Yellow', 'Green', 'Blue-green', 'Blue', 'Purple', 'Brown', 'Natural', 'White', 'Gray', 'Black', 'Multicolored']

const COLOR_WORDS: [string, RegExp][] = [
  ['Multicolored', /multi|variegat|rainbow|speckle|confetti|tweed|marl|ombre|gradient|stripe/],
  ['Blue-green', /teal|turquoise|aqua|seafoam|sea ?glass|peacock|lagoon|spruce|cyan|\\bpool\\b|mermaid/],
  ['Pink', /pink|rose|blush|fuchsia|magenta|coral|peony|salmon|flamingo|carnation|raspberry|cotton candy|blossom/],
  ['Purple', /purple|violet|plum|mulberry|lavender|lilac|aubergine|eggplant|grape|mauve|amethyst|orchid|iris|huckleberry|pansy|twilight/],
  ['Red', /\bred\b|scarlet|crimson|burgundy|wine|cherry|ruby|garnet|maroon|brick|cranberry|claret|poppy|tomato|merlot|sangria|currant|salsa/],
  ['Orange', /orange|rust|pumpkin|terracotta|copper|tangerine|apricot|amber|persimmon|paprika|peach/],
  ['Yellow', /yellow|gold|mustard|lemon|honey|butter|saffron|ochre|sunflower|maize|straw|cornmeal|tu?rmeric/],
  ['Green', /green|olive|sage|moss|forest|emerald|mint|fern|pine|lime|jade|pistachio|basil|ivy|loden|celadon|salvia|peapod|ficus|serpent/],
  ['Blue', /blue|navy|indigo|denim|cobalt|sky|azure|sapphire|ocean|marine|midnight|cornflower|periwinkle|lapis|ciel|baltic|poseidon|\\bsurf\\b|\\bsea\\b|abyss/],
  ['Brown', /brown|chocolate|mocha|coffee|espresso|walnut|chestnut|caramel|cinnamon|cocoa|toffee|tobacco|sienna|umber|bark|hazel/],
  ['Gray', /gr[ae]y|charcoal|silver|slate|pewter|ash|smoke|graphite|steel|stone|fog|flannel|\\bmist\\b|marble|pumice|platinum|storm/],
  ['Black', /black|ebony|onyx|\bjet\b|\bcoal\b|raven/],
  ['White', /white|snow|\bmilk\b|chalk|optic/],
  ['Natural', /natural|cream|ecru|ivory|oatmeal|undyed|beige|sand|linen|wheat|parchment|bone|vanilla|camel|tan\b|fawn|taupe|champagne|crème|creme|oyster|\\bbare\\b|\\bfaun\\b/],
]

/** Ravelry's color family when the entry has one; otherwise a guess from the colorway name. */
export function colorFamily(ravelryFamily: string | null | undefined, colorway: string): string {
  if (ravelryFamily) return ravelryFamily
  const name = colorway.toLowerCase()
  for (const [family, words] of COLOR_WORDS) if (words.test(name)) return family
  return ''
}

const FIBER_WORDS: [string, RegExp][] = [
  ['Cashmere', /cashmere/], ['Mohair', /mohair/], ['Silk', /silk/], ['Alpaca', /alpaca/], ['Merino', /merino/], ['Yak', /yak/], ['Angora', /angora/],
  ['Camel', /camel/], ['Llama', /llama/], ['Cotton', /cotton/], ['Linen', /linen|flax/], ['Bamboo', /bamboo/], ['Nylon', /nylon|polyamide/],
  ['Acrylic', /acrylic/], ['Wool', /wool|shetland|lambswool|bfl|corriedale|targhee|rambouillet/],
]

/** Fibers, most plentiful first: from Ravelry's yarn record when there is one, else from words in the yarn's name. */
export function fibersOf(ravelryFibers: { name: string; percentage?: number }[], name: string): string[] {
  if (ravelryFibers.length) return [...ravelryFibers].sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0)).map((f) => f.name)
  const lower = name.toLowerCase()
  return FIBER_WORDS.filter(([, words]) => words.test(lower)).map(([fiber]) => fiber)
}

export type Facet = 'name' | 'weight' | 'color' | 'fiber'

const order = (list: string[], value: string) => { const i = list.indexOf(value); return i < 0 ? list.length : i }

/** Group yarns under headings for the chosen facet, headings in a sensible order, yarns by name within each. */
export function groupYarns(yarns: Yarn[], facet: Facet): { heading: string; yarns: Yarn[] }[] {
  const byName = (a: Yarn, b: Yarn) => a.name.localeCompare(b.name) || a.colorway.localeCompare(b.colorway)
  if (facet === 'name') return [{ heading: '', yarns: [...yarns].sort(byName) }]
  const key = (y: Yarn) => (facet === 'weight' ? y.weight : facet === 'color' ? y.colorFamily : y.fibers?.[0]) || ''
  const groups = new Map<string, Yarn[]>()
  for (const y of yarns) groups.set(key(y), [...(groups.get(key(y)) ?? []), y])
  const rank = (h: string) => (h === '' ? 999 : facet === 'weight' ? order(WEIGHTS, h) : facet === 'color' ? order(COLOR_FAMILIES, h) : 0)
  const unknown = facet === 'weight' ? 'Weight not recorded' : facet === 'color' ? 'Color not recognised' : 'Fiber not recorded'
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([heading, list]) => ({ heading: heading || unknown, yarns: list.sort(byName) }))
}
