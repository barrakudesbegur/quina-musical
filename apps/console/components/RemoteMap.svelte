<script lang="ts">
  let { active = '' } = $props();
  const uid = $props.id();
  const paint = (id: string) => 'url(#' + uid + id + ')';
  const go = (key: string) => active.split(' ').includes(key);
  const lit = (key: string) => (go(key) ? '#ffcd39' : paint('key'));
</script>

<svg class="map" viewBox="0 0 202 450" aria-hidden="true" focusable="false" stroke-linejoin="round" stroke-linecap="round">
  <defs>
    <linearGradient id={uid + 'case'}>
      <stop stop-color="#b6b7c8" /><stop offset=".055" stop-color="#f8faff" /><stop offset=".14" stop-color="white" />
      <stop offset=".8" stop-color="#fcfcff" /><stop offset=".94" stop-color="#edf0f7" /><stop offset="1" stop-color="#babccd" />
    </linearGradient>
    <linearGradient id={uid + 'key'} x2="0" y2="1">
      <stop stop-color="white" /><stop offset=".5" stop-color="#f4f5fb" /><stop offset="1" stop-color="#d5d9ea" />
    </linearGradient>
    <radialGradient id={uid + 'glass'} cx=".39" cy=".35" r=".65">
      <stop stop-color="white" /><stop offset=".77" stop-color="#edf4ff" /><stop offset=".89" stop-color="#ccd5e5" /><stop
        offset=".98"
        stop-color="#fcfdff"
      />
    </radialGradient>
    <pattern id={uid + 'holes'} width="7.5" height="7.5" patternUnits="userSpaceOnUse">
      <circle cx="3" cy="3" r="1.85" fill="#777c95" />
    </pattern>
    <clipPath id={uid + 'rear'}><circle r="41.5" cx="153" cy="128" /></clipPath>
  </defs>
  <g transform="translate(7 5)">
    <rect x="2" y="5" width="104" height="434" rx="14" fill="#1e1941" opacity=".16" />
    <rect width="102" height="434" rx="12" fill={paint('case')} stroke="#35374d" stroke-width="2.8" />
    <path d="M7 16Q7 6 16 6H86Q95 6 95 16V410" stroke="#fff" stroke-width="3" fill="none" />
    <path d="M9 421Q12 428 26 428H79Q93 428 95 420" stroke="#c6c6d8" stroke-width="2" fill="none" />
    <circle cx="22" cy="24" r="10.5" fill={paint('key')} stroke="#b6b9ca" stroke-width="1.6" />
    <path d="M19.2 20.6a5.2 5.2 0 1 0 5.6 0M22 18v6" stroke="#ef4653" stroke-width="1.65" fill="none" />
    <text x="22" y="45" font-size="7.6" text-anchor="middle" fill="#9d4655">POWER</text>
    <g transform="translate(51 83)">
      <path
        d="M-10-28H10V-10H28V10H10V28H-10V10H-28V-10H-10Z"
        fill="#a0a5ba"
        stroke="#a0a5ba"
        stroke-width="3"
        transform="translate(0 2)"
      />
      <path
        d="M-10-28H10V-10H28V10H10V28H-10V10H-28V-10H-10Z"
        fill={lit('dpad')}
        stroke={go('dpad') ? '#34274c' : '#676e88'}
        stroke-width="1.8"
      />
      <circle r="6" fill="#56617e" opacity=".09" />
      {#each [0, 90, 180, 270] as a}<path
          d="M-3 -18L0 -22L3 -18"
          stroke="#707890"
          stroke-width="1.9"
          fill="none"
          transform={'rotate(' + a + ')'}
        />{/each}
    </g>
    <g transform="translate(51 150)">
      <circle r="25" fill="#c6cbdb" />
      <circle r="22.2" fill={go('a') ? '#ffcd39' : paint('glass')} stroke={go('a') ? '#32254c' : '#7a8399'} stroke-width="2" />
      <text y="8" text-anchor="middle" font-size="25" fill="#26263f">A</text>
    </g>
    {#each [20, 51, 82] as x, i}
      {@const group = i === 1 ? 'home' : 'talk'}
      <circle cx={x} cy="212" r="11.5" fill="#acb3c5" />
      <circle cx={x} cy="210" r="10.8" fill={lit(group)} stroke={go(group) ? '#302543' : '#7f879e'} stroke-width="1.55" />
      {#if i === 1}
        <path d="M44 210l7-6 7 6h-2v6h-4v-4h-2v4h-4v-6Z" fill="#2499e0" />
      {:else}
        <path d="M-4.5 0H4.5" transform={'translate(' + x + ' 210)'} stroke="#272941" stroke-width="2.2" />
        {#if i === 2}<path d="M82 205.5v9" stroke="#272941" stroke-width="2.2" />{/if}
      {/if}
    {/each}
    <text x="51" y="234" font-size="9" text-anchor="middle" fill="#63718a">HOME</text>
    <rect x="32" y="241" width="38" height="44.7" fill={paint('holes')} />
    {#each [318, 359] as y, i}
      <circle cx="51" cy={y + 2} r="16.7" fill="#b3bbd1" />
      <circle cx="51" cy={y} r="15" fill={lit('back')} stroke={go('back') ? '#302543' : '#777e99'} stroke-width="1.65" />
      <text x="51" y={y + 6.6} font-size="20" fill="#292942" text-anchor="middle">{i + 1}</text>
    {/each}
    {#each [0, 1, 2, 3] as i}
      <rect
        x={24 + i * 15}
        y="394"
        width="9"
        height="8"
        rx="1"
        fill={i ? '#b3b8c5' : '#24c5ff'}
        stroke={i ? '#979eb2' : '#1574a9'}
        stroke-width="1"
      />
    {/each}
  </g>
  <path d="M87 155L111 148" stroke="#73728d" stroke-width="2.3" stroke-dasharray="3 4" />
  <g clip-path={paint('rear')}>
    <rect x="108" y="80" width="90" height="96" fill={paint('case')} />
    <path d="M115 154Q119 140 118 130Q118 90 153 89Q188 90 188 130Q187 140 191 154" stroke="#d3d5e0" fill="#e2e4ef" stroke-width="3" />
    <rect x="132" y="95" width="42" height="70" rx="19" fill="#838aa3" />
    <rect x="135" y="98" width="36" height="61" rx="15" fill={go('b') ? '#ffcd39' : '#fbfcff'} stroke="#646a84" stroke-width="2" />
    <path d="M139 119Q153 108 167 119" stroke="#c3c8dc" fill="none" stroke-width="1.6" />
    <text x="153" y="141" fill="#25233c" text-anchor="middle" font-size="23">B</text>
  </g>
  <circle r="42" cx="153" cy="128" fill="none" stroke={go('b') ? '#e68c00' : '#373650'} stroke-width="2.8" />
  <text x="154" y="192" fill="var(--sub)" text-anchor="middle" font-size="16">Darrere</text>
</svg>

<style>
  @layer app {
    .map {
      height: auto;
      max-height: 440px;
      width: 100%;
      display: block;
      overflow: visible;
    }
    text {
      font-family: var(--font-body);
      font-weight: 900;
      letter-spacing: 0;
      text-transform: none;
    }
  }
</style>
