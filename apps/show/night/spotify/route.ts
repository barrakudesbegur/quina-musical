import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';

export class Route {
  ready = false;
  label = '';
  signalAt = 0;
  private last = 0;
  private child?: ChildProcessWithoutNullStreams;
  private timer?: NodeJS.Timeout;
  private target = 0;
  private fade = 0;

  open(binary: string, output: string, failed: (message: string, manual?: boolean) => void, receiverPid: number) {
    this.close();
    const child = this.child = spawn(binary, [output, String(receiverPid)]);
    const fail = (msg: string, manual = false) => {
      if (child !== this.child) return;
      this.close();
      failed(msg, manual);
    };
    child.on('error', () => fail('No s’ha pogut preparar la sortida.'));
    child.on('exit', () => fail('Sortida de Spotify desconnectada.'));
    child.stdin.on('error', () => fail('S’ha perdut la sortida.'));
    child.stderr.resume();
    createInterface({ input: child.stdout }).on('line', line => {
      if (child !== this.child) return;
      if (line.startsWith('error ')) return fail(line.slice(6));
      if (line.startsWith('manual ')) return fail(line.slice(7), true);
      this.last = Date.now();
      if (line === 'audio') this.signalAt = this.last;
      if (line === 'ready' || line === 'monitor') {
        this.label = line === 'monitor' ? 'Altaveus del Mac · només assaig' : output;
        this.ready = true;
      }
    });
    this.last = Date.now();
    this.timer = setInterval(() => {
      if (Date.now() - this.last > (this.ready ? 1200 : 60000)) {
        // Never ready: macOS is probably still asking for permission.
        fail('La sortida no respon. Revisa els permisos al Mac.', !this.ready);
      } else if (this.ready) this.write();
    }, 200);
  }

  level(gain: number, ms: number) {
    this.target = Math.max(0, Math.min(1, gain));
    this.fade = ms;
    if (this.ready) this.write();
  }
  private write() {
    this.child?.stdin.write(this.target.toFixed(5) + ' ' + this.fade + '\n');
  }
  close() {
    clearInterval(this.timer);
    this.child?.stdin.end('0 0\n');
    this.child = undefined;
    this.ready = false;
    this.target = this.signalAt = 0;
    this.label = '';
  }
}
