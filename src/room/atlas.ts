export const atlas = {
  sectional: [4, 4, 630, 413],
  jute: [640, 4, 359, 359],
  garden: [1005, 4, 366, 358],
  kilim: [1377, 4, 366, 354],
  poppy: [4, 423, 339, 319],
  botanic: [349, 423, 343, 316],
  leather: [698, 423, 304, 304],
  cream: [1008, 423, 282, 276],
  pouf: [1296, 423, 280, 276],
  teal: [1582, 423, 285, 275],
  braid: [4, 748, 257, 260],
  wicker: [267, 748, 253, 257],
  bistro: [526, 748, 239, 252],
  ottoman: [771, 748, 325, 223],
  linen: [1102, 748, 350, 217],
  moss: [1458, 748, 370, 216],
  sunset: [4, 1014, 350, 214],
  plant: [360, 1014, 208, 212],
  chair: [574, 1014, 223, 212],
  table: [803, 1014, 309, 210],
  spruce: [1118, 1014, 350, 209],
  paprika: [1474, 1014, 370, 208],
  cognac: [4, 1234, 370, 207],
  novel: [380, 1234, 160, 204],
  books: [546, 1234, 366, 203],
  basket: [694, 1447, 190, 195],
  shelf: [1092, 1447, 370, 191],
  flowers: [1468, 1447, 160, 191],
  walnut: [1634, 1447, 336, 186],
  tea: [4, 1649, 354, 184],
  vinyl: [364, 1649, 370, 181],
  cane: [740, 1649, 339, 181],
  oval: [1085, 1649, 350, 176],
  candle: [1441, 1649, 160, 174],
  succulent: [1607, 1649, 160, 165],
  woolTeal: [1773, 1649, 160, 165],
  roundPillow: [4, 1839, 160, 162],
  woolOchre: [170, 1839, 160, 161],
  woolCream: [336, 1839, 160, 161],
  sprigPillow: [502, 1839, 160, 159],
  stripePillow: [668, 1839, 160, 159],
  coffee: [834, 1839, 160, 158],
  woolCoral: [1000, 1839, 160, 158],
  honeyPillow: [1166, 1839, 160, 156],
  radio: [1332, 1839, 160, 137],
  pot: [920, 1234, 160, 121],
  album: [1086, 1234, 160, 121],
  lamp: [1252, 1234, 103, 104],
  piano: [4, 2010, 383, 182],
  studio: [412, 2010, 396, 177],
  chaise: [820, 2010, 391, 182],
  planter: [1228, 2010, 382, 182],
  sewing: [4, 2202, 396, 181],
  records: [412, 2202, 396, 166],
  throws: [820, 2202, 396, 164],
  sienna: [1228, 2202, 396, 160],
} as const;
export type Item = keyof typeof atlas;

// Measured in atlas pixels. Only the plain upholstery can widen. The arms,
// centre piping, throw and tuft buttons keep their original proportions.
type Band = readonly [from: number, to: number, extra: number];
export const sofaBands: Partial<Record<Item, readonly Band[]>> = {
  spruce: [
    [62, 150, 35],
    [198, 286, 33],
  ],
  moss: [
    [132, 174, 26],
    [208, 248, 18],
    [275, 308, 18],
  ],
};

export function artWidth(item: Item) {
  const added = sofaBands[item]?.reduce((sum, band) => sum + band[2], 0);
  return atlas[item][2] + (added ?? 0);
}

export const coats = [
  'ginger',
  'silver',
  'tuxedo',
  'siamese',
  'snow',
  'calico',
  'blue',
  'tabby',
  'midnight',
  'apricot',
  'tortie',
  'patch',
] as const;
export type Coat = (typeof coats)[number];
export type Detail =
  | 'honeyPillow'
  | 'sprigPillow'
  | 'stripePillow'
  | 'roundPillow'
  | 'succulent'
  | 'novel'
  | 'coffee'
  | 'radio'
  | 'candle'
  | 'pot'
  | 'album'
  | 'flowers'
  | 'woolOchre'
  | 'woolTeal'
  | 'woolCream'
  | 'woolCoral';
// Some small sprites can stand alone as well as decorate a tabletop.
export type Furnishing =
  Exclude<Item, Coat | Detail> | 'succulent' | 'flowers' | 'novel';
