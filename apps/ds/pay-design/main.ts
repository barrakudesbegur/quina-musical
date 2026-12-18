// «Com pagues?» round 3, the design options (18 Dec; development only, like the gallery: /ds/pay-design/). The phone's
// look (player.css), its touch sounds and haptics, and every state of options A (boxed), B (unboxed) and C (the
// console's folder tabs) at 390 px, plus the new components (packages/ui/components: OptionTabs, Tray, ListRow,
// CardFace, MoneyToken, TotalLine) in their states. Screenshots: temp/shots-pay-design/shoot.ts.
import '../../../packages/ui/tokens.css';
import '../../../packages/ui/base.css';
import '../../player/player.css';
import { mount } from 'svelte';
import { wireTouchSounds } from '../../../packages/ui/sounds/delegate.ts';
import { registerTouchSounds } from '../../../packages/ui/sounds/touch.ts';
import { Sounds } from '../../player/device/sounds.ts';
import { PLAYER_TOUCH } from '../../player/device/touch-rules.ts';
import PayDesign from './PayDesign.svelte';

registerTouchSounds(new Sounds());
wireTouchSounds(document, PLAYER_TOUCH);

const target = document.getElementById('app');
if (!target) throw new Error('pay-design: #app is missing from index.html');
mount(PayDesign, { target });
