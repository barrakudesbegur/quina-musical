// G4's data: a sponsor as the logo components draw it (the plan's sponsor, or the stage's SponsorView).
export interface SponsorLogo {
  /** The sponsor's public name: the logo's alt text, and what shows while it has no logo. */
  readonly name: string;
  /** Its sticker (D328): the prepared sticker file (`/media/<key>.png` with a `.jxl` beside it), shown as it is, or null until it is uploaded. */
  readonly logo: string | null;
}
