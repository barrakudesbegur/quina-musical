<script lang="ts">
  // The dot sits on Horari's timeline. It rings once on entry and when a forecast changes.
  import { S } from '../strings.ts';

  let { forecastKey }: { forecastKey: string } = $props();
</script>

<p class="schedule__live" data-anim="forecast-ping">
  <span class="schedule__live-label">{S.scheduleLive}</span>
  <span class="schedule__live-dot" aria-hidden="true">{#key forecastKey}<span class="schedule__live-ping"></span>{/key}</span>
  <span>{S.scheduleAdjusting}</span>
</p>
