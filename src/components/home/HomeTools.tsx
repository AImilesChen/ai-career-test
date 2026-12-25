import { TrackedLink } from '../TrackedLink';
import { Icon } from './Icon';

const groups = [
  {
    name: 'Resume & cover letter',
    icon: 'ClipboardDocumentCheck',
    links: [
      ['ATS Resume Checker', '/ats-resume-checker'],
      ['Resume Templates', '/resume-templates'],
      ['Resume Builder', '/workspace/resumes/new'],
      ['Cover Letter Builder', '/workspace/cover-letters/new'],
    ],
  },
  {
    name: 'Interview & offers',
    icon: 'ChatBubbleLeftRight',
    links: [
      ['Interview Prep', '/interview-prep'],
      ['Interview Practice', '/workspace/interview-practice/new'],
      ['Text Mock Interviews', '/workspace/mock-interviews/new'],
      ['Negotiation Planner', '/workspace/negotiations/new'],
    ],
  },
  {
    name: 'Career planning',
    icon: 'GlobeAmericas',
    links: [
      ['Explore Careers', '/careers'],
      ['Career Growth', '/growth'],
      ['Career Coach', '/workspace?tab=coach&open=1'],
      ['Job Feed', '/workspace?tab=jobs&open=1'],
    ],
  },
] as const;

export function HomeTools({ menu = false }: { menu?: boolean }) {
  return (
    <div className="home-tools">
      {groups.map(({ name, icon, links }) => (
        <div key={name}>
          <strong>
            <Icon name={icon} />
            {name}
          </strong>
          {links.map(([label, href]) => (
            <TrackedLink
              key={href}
              href={href}
              prefetch={false}
              analyticsEvent="navigation_click"
              analyticsProperties={{
                destination: href,
                placement: menu ? 'career_tools_menu' : 'career_toolkit',
              }}
            >
              {label}
            </TrackedLink>
          ))}
        </div>
      ))}
    </div>
  );
}
