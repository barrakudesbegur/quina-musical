<script lang="ts">
  // The drum drawn as a sticker (the user, 4 Dec, B3: "a svg with the drum" on the empty Historial): the home's drum in
  // the design system's drawing style, ink outlines, flat colours, the 3D edges and the hard drop. Three covers on the
  // ring, the middle one in the gold window with a music note, the side ones turned away, and two spin marks. Decoration
  // only (the words under it say what Historial will hold). Colours are the tokens, so it follows the theme.
</script>

<svg class="drum-art" viewBox="0 0 240 150" aria-hidden="true" focusable="false">
  <!-- the drop under the whole drum -->
  <rect class="drum-art__drop" x="14" y="34" width="216" height="104" rx="22" />
  <!-- the drum's panel -->
  <rect class="drum-art__panel" x="10" y="28" width="216" height="104" rx="22" />
  <!-- the side covers, turned away on the ring -->
  <path class="drum-art__tile drum-art__tile--left" d="M28 52 L76 46 L76 114 L28 108 Z" />
  <path class="drum-art__tile drum-art__tile--right" d="M160 46 L208 52 L208 108 L160 114 Z" />
  <path class="drum-art__shine" d="M34 58 L70 54" />
  <path class="drum-art__shine" d="M166 54 L202 58" />
  <!-- the window: the gold ring round the cover that lands -->
  <rect class="drum-art__ring" x="70" y="22" width="96" height="116" rx="20" />
  <rect class="drum-art__ring-edge" x="70" y="126" width="96" height="12" rx="6" />
  <rect class="drum-art__tile drum-art__tile--middle" x="82" y="34" width="72" height="86" rx="10" />
  <!-- the note on the middle cover -->
  <path class="drum-art__note-stem" d="M112 94 V58 L134 52 V86" />
  <circle class="drum-art__note-head" cx="106" cy="95" r="8" />
  <circle class="drum-art__note-head" cx="128" cy="87" r="8" />
  <!-- the spin marks -->
  <path class="drum-art__spin" d="M10 18 Q 34 6 58 12" />
  <path class="drum-art__spin" d="M182 12 Q 206 6 230 18" />
</svg>

<style>
  @layer app {
  .drum-art {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  /* inked pieces: the outline the design system draws round everything */
  .drum-art__panel,
  .drum-art__tile,
  .drum-art__ring,
  .drum-art__ring-edge,
  .drum-art__note-head {
    stroke: var(--color-line);
    stroke-width: 4;
  }

  .drum-art__drop {
    fill: var(--color-night-shadow);
  }

  .drum-art__panel {
    fill: var(--color-panel);
  }

  .drum-art__tile--left {
    fill: var(--color-cyan);
  }

  .drum-art__tile--right {
    fill: var(--color-pink);
  }

  .drum-art__tile--middle {
    fill: var(--color-purple);
  }

  .drum-art__shine {
    fill: none;
    stroke: rgb(255 255 255 / 0.55);
    stroke-width: 3;
  }

  .drum-art__ring {
    fill: var(--color-gold);
  }

  .drum-art__ring-edge {
    fill: var(--color-gold-edge);
  }

  .drum-art__note-stem {
    fill: none;
    stroke: var(--color-snow);
    stroke-width: 6;
  }

  .drum-art__note-head {
    fill: var(--color-snow);
    stroke-width: 3;
  }

  .drum-art__spin {
    fill: none;
    stroke: var(--color-gold);
    stroke-width: 4;
  }
  }
</style>
