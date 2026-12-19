// Sponsor acknowledgements by edition and play order. Keep the v3 plan readable by
// already installed Macs, which reject unknown fields. Prize donors come from the plan.
// Source: Premis paneres, 19 Dec (second export). Desgraciat is played after Quina 5.
// La Palma appears in panera 8 without an item. Thank them without promising a prize.
export const editionThanks: Readonly<Record<string, Readonly<Record<number, readonly string[]>>>> = {
  '26': {
    1: ['croack', 'villas-begur'],
    2: ['brava-social-media', 'cales-begur'],
    3: ['ivan-gastronomic', 'ricard-cuadrado'],
    4: ['garatge-mediterra'],
    6: ['pintures-vicens-costa', 'eva-oller'],
    7: ['do2', 'finestres-reylo'],
    8: ['installacions-poch', 'construccions-bolivar'],
    9: ['domus', 'la-bionda', 'la-palma'],
    10: ['fusteria-pascual', 'recutrans'],
    11: ['la-havana', 'casa-begur'],
    12: ['p-martin-llamas', 'carles-ponsati'],
  },
};
