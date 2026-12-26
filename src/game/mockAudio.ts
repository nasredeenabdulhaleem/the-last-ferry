/** A silent sound engine that writes down every call. For tests and the UI dev page. */
import type { Volumes } from '../save';
import type { Phase, RadioSet } from '../story';
import type { AudioPort, CaptionEvent, SpokenLine } from './ports';

export class MockAudio implements AudioPort {
  readonly calls: string[] = [];
  volumes: Volumes | null = null;
  paused = false;
  private readonly listeners = new Set<(e: CaptionEvent) => void>();

  private log(text: string): void {
    this.calls.push(text);
    if (this.calls.length > 4000) this.calls.splice(0, 1000);
  }
  /** Test helper: the engine captions a sound of its own. */
  caption(event: CaptionEvent): void {
    for (const fn of [...this.listeners]) fn(event);
  }
  unlock(): void {
    this.log('unlock');
  }
  sfx(id: string): void {
    this.log(`sfx ${id}`);
  }
  music(id: string | null): void {
    this.log(`music ${id ?? 'none'}`);
  }
  radio(state: RadioSet): void {
    this.log(`radio ${state}`);
  }
  speak(line: SpokenLine): void {
    this.log(`speak ${line.speakerId}${line.radio ? ' (radio)' : ''}${line.lost ? ' (lost)' : ''} ${line.lineId}`);
  }
  stopSpeech(): void {
    /* nothing to stop */
  }
  bell(): void {
    this.log('bell');
  }
  setNight(night: number): void {
    this.log(`setNight ${night}`);
  }
  setPhase(phase: Phase): void {
    this.log(`setPhase ${phase}`);
  }
  setVolumes(volumes: Volumes): void {
    this.volumes = { ...volumes };
  }
  setPaused(paused: boolean): void {
    if (paused !== this.paused) this.log(`setPaused ${paused}`);
    this.paused = paused;
  }
  onCaption(listener: (event: CaptionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
}
