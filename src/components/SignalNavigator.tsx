import type { CSSProperties } from 'react';

const orbitNodes = [
  { orbit: 1, angle: '18deg', delay: '-2s' },
  { orbit: 1, angle: '204deg', delay: '-8s' },
  { orbit: 2, angle: '82deg', delay: '-4s' },
  { orbit: 2, angle: '266deg', delay: '-11s' },
  { orbit: 3, angle: '134deg', delay: '-6s' },
  { orbit: 3, angle: '326deg', delay: '-14s' },
];

export function SignalNavigator() {
  return (
    <div className="signal-navigator panel" data-signal-navigator aria-hidden="true">
      <div className="signal-ambient" />
      <div className="signal-grid" />
      <div className="signal-readout signal-readout-top">
        <span>LIVE SIGNAL MAP</span>
        <span className="signal-live-dot" />
      </div>

      <div className="signal-field">
        <div className="signal-sweep" data-radar-sweep />
        {[1, 2, 3].map((orbit) => (
          <div
            className={`signal-orbit signal-orbit-${orbit}`}
            data-signal-orbit
            key={orbit}
          >
            {orbitNodes
              .filter((node) => node.orbit === orbit)
              .map((node) => (
                <span
                  className="signal-node"
                  data-signal-node
                  key={`${node.orbit}-${node.angle}`}
                  style={{
                    '--node-angle': node.angle,
                    '--node-delay': node.delay,
                  } as CSSProperties}
                />
              ))}
          </div>
        ))}
        <div className="signal-axis signal-axis-x" />
        <div className="signal-axis signal-axis-y" />
        <div className="signal-pulse" data-signal-pulse />
        <div className="signal-core">
          <span className="signal-core-kicker">CAREER FIT</span>
          <strong>Signal<br />Navigator</strong>
          <span className="signal-core-score">4 dimensions</span>
        </div>
      </div>

      <div className="signal-readout signal-readout-bottom">
        <span><i /> Interests</span>
        <span><i /> Traits</span>
        <span><i /> Values</span>
        <span><i /> Skills</span>
      </div>
    </div>
  );
}
