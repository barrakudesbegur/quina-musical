<script lang="ts">
  // Horari's «Previsió en directe» (the user, 18 Dec 2026: "discreately indicate that the sehcdule prediction updates in
  // real time"): quiet words over the rows with a small green dot. Plain text: never a control, never announced (no live
  // region: the times change, the words don't). The dot rings out once as it shows and again whenever `forecastKey`
  // changes, that is whenever a «~» time moves (`forecast-ping` in ANIMATIONS.md; none with reduced motion).
  import { S } from '../strings.ts';

  let { forecastKey }: { forecastKey: string } = $props();
</script>

<p class="schedule__live" data-anim="forecast-ping">
  <span class="schedule__live-dot" aria-hidden="true">{#key forecastKey}<span class="schedule__live-ping"></span>{/key}</span>
  {S.scheduleLive}
</p>
