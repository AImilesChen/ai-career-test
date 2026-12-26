import { TrackedLink } from '../TrackedLink';
import { Icon } from './Icon';

import { checker, resourceGroups } from '../navigation';

export function HomeTools() {
  return (
    <div className="home-tools">
      {['RESUME', 'INTERVIEW', 'CAREER'].map((group) => {
        const { name, symbol, items } = resourceGroups.find((value) => value.label === group)!;
        const links = group === 'RESUME' ? [checker, ...items.filter((item) => !item.history)] : items;
        return (
          <div key={name}>
            <strong>
              <Icon name={symbol} />
              {name}
            </strong>
            {links.map(({ label, href, start }) => (
              <TrackedLink
                key={href}
                href={start || href}
                prefetch={false}
                analyticsEvent="navigation_click"
                analyticsProperties={{ destination: start || href, placement: 'career_toolkit' }}
              >
                {label}
              </TrackedLink>
            ))}
          </div>
        );
      })}
    </div>
  );
}
