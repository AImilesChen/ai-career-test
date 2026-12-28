import { empty, type Draft } from '@/lib/builder-model';
export const seed: Draft = {
  ...empty(),
  layout: 'application',
  title: 'Nora Bennett · Product Design',
  name: 'Nora Bennett',
  role: 'Senior Product Designer',
  contact: 'Portland, OR   |   nora@example.org   |   nora.example.org',
  summary: 'Product designer working on software for growing businesses.',
  jobs: [
    {
      company: 'Harbor Studio',
      title: 'Senior Product Designer',
      dates: 'Mar 2022 – Present',
      lines:
        '• I was responsible for designing a new checkout flow in Figma. This increased completion from 68% to 84%.\n• I interviewed 24 merchants to identify barriers to setting up online stores.\n• I developed a shared library of 48 accessible components for three product teams.\n• I mentored two junior designers through weekly design critiques.',
    },
    {
      company: 'Brink & Co.',
      title: 'Product Designer',
      dates: 'Jun 2019 – Feb 2022',
      lines:
        '• I designed a mobile inventory dashboard for independent retailers.\n• I tested interactive prototypes with store managers in order to refine stock alerts.\n• I collaborated with engineers on keyboard navigation and screen reader support.',
    },
  ],
  projects:
    'Open Forms  |  Community project\n• I created a set of accessible form patterns for volunteer developers.\n• I documented validation rules and tested the forms with keyboard users.',
  education: 'BFA in Interaction Design | Pacific Arts College, 2019',
  skills: 'Figma, Prototyping, User research, Usability testing, HTML, CSS, Jira',
};
