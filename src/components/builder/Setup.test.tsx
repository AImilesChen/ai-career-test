import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { empty, plain, type RequestData } from '@/lib/builder-model';
import { Engine } from './local';
import { useState } from 'react';
import { WorkDates } from './WorkDates';
import { Setup } from './Setup';

it('previews partial details without requiring a work example and clears the preview with the form', async () => {
  const engine = new Engine();
  const run = vi.spyOn(engine, 'run').mockImplementation(async (request: RequestData) => {
    if (request.type !== 'render') throw new Error('Unexpected generation');
    const text = plain(request.draft);
    return { pdf: new Uint8Array(), pages: [[{ text, x: 0, y: 20, fill: '#000' }]] };
  });
  render(<Setup initial={empty()} created engine={engine} posting="" back={vi.fn()} finish={vi.fn()} />);
  const panel = () => screen.getByRole('complementary');
  const fill = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
  expect(panel()).toHaveTextContent('as you type');
  fill('Full name', 'Alex Reed');
  await waitFor(() => expect(panel()).toHaveTextContent('Alex Reed'));
  fill('Email or phone', 'alex@example.org');
  fill('Job title', 'Analyst');
  await waitFor(() => expect(panel()).toHaveTextContent('Alex Reed alex@example.org WORK EXPERIENCE Analyst'));
  for (const key of ['Full name', 'Email or phone', 'Job title']) fill(key, '');
  expect(panel()).toHaveTextContent('as you type');
  expect(panel()).not.toHaveTextContent('Alex Reed');
  fill('Company', 'Northwind');
  await waitFor(() => expect(panel()).toHaveTextContent('Northwind'));
  expect(panel()).not.toHaveTextContent('Alex Reed');
  for (const [request] of run.mock.calls) {
    expect(request.type).toBe('render');
    if (request.type === 'render') expect(request.draft.jobs[0].lines).toBe('');
  }
});

function Dates({ initial = '' }: { initial?: string }) {
  const [value, change] = useState(initial);
  return <>
    <WorkDates value={value} index={0} change={change} />
    <output>{value}</output>
  </>;
}

it('supports optional months, ongoing roles and clearing dates without guessing dates', () => {
  render(<Dates />);
  const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const out = screen.getByRole('status');
  expect(out).toBeEmptyDOMElement();
  expect(screen.getByLabelText('Start month')).toBeDisabled();
  set('Start year', '2023');
  expect(out).toHaveTextContent(/^2023$/);
  set('Start month', '4');
  expect(within(screen.getByLabelText('End year')).queryByText('2022')).toBeNull();
  set('End year', '2023');
  const months = within(screen.getByLabelText('End month'));
  expect(months.getByText('Mar')).toBeDisabled();
  expect(months.getByText('Apr')).toBeEnabled();
  set('End month', '6');
  expect(out).toHaveTextContent('Apr 2023 – Jun 2023');
  fireEvent.click(screen.getByLabelText('I still work here'));
  expect(screen.queryByLabelText('End year')).toBeNull();
  expect(out).toHaveTextContent('Apr 2023 – Present');
  fireEvent.click(screen.getByLabelText('I still work here'));
  expect(out).toHaveTextContent('Apr 2023 – Jun 2023');
  set('End year', '');
  set('Start year', '');
  expect(out).toBeEmptyDOMElement();
});

it('leaves unrecognized date text unchanged until the user selects a replacement', () => {
  render(<Dates initial="2023-1-1" />);
  fireEvent.click(screen.getByText('Choose dates'));
  expect(screen.getByRole('status')).toHaveTextContent('2023-1-1');
  fireEvent.click(screen.getByText('Keep original dates'));
  expect(screen.getByLabelText('Dates')).toHaveValue('2023-1-1');
  fireEvent.click(screen.getByText('Choose dates'));
  fireEvent.change(screen.getByLabelText('Start year'), { target: { value: '2024' } });
  expect(screen.getByRole('status')).toHaveTextContent(/^2024$/);
});

it('lets users pick a title, skills and degree without overwriting typed details', () => {
  render(<Setup initial={empty()} created engine={new Engine()} posting="" back={vi.fn()} finish={vi.fn()} />);
  const title = screen.getByLabelText('Job title');
  fireEvent.focus(title);
  fireEvent.keyDown(title, { key: 'ArrowDown' });
  fireEvent.keyDown(title, { key: 'Enter' });
  expect(title).toHaveValue('Data Analyst');
  expect(screen.getByLabelText('Skills')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('Skills'), { target: { value: 'Custom skill' } });
  fireEvent.click(screen.getByText('+ SQL'));
  expect(screen.getByLabelText('Skills')).toHaveValue('Custom skill, SQL');
  expect(screen.queryByText('+ SQL')).toBeNull();
  const school = screen.getByLabelText('School or university');
  fireEvent.change(school, { target: { value: 'West College' } });
  const degree = screen.getByLabelText('Degree');
  fireEvent.change(degree, { target: { value: 'Bachelor of Arts' } });
  fireEvent.change(degree, { target: { value: 'MBA' } });
  expect(degree).toHaveValue('MBA');
  expect(school).toHaveValue('West College');
  fireEvent.click(screen.getByText('Add education'));
  expect(screen.getAllByLabelText('Degree')[1]).toHaveValue('');
  fireEvent.change(screen.getAllByLabelText('School or university')[1], {target:{value:'New College'}});
  fireEvent.click(screen.getByLabelText('Remove school 1'));
  expect(screen.getByLabelText('School or university')).toHaveValue('New College');
});

it('points to the specific role with a bad legacy date even when another role has a valid date', async () => {
  const draft = empty();
  draft.name = 'Alex Reed';
  const job = { title: 'Analyst', company: 'Northwind', lines: 'Created inventory reports', dates: '2023-1-1' };
  draft.jobs = [job, { ...job, dates: 'invalid' }];
  render(<div className="resumeStudio">
    <Setup initial={draft} created engine={new Engine()} posting="" back={vi.fn()} finish={vi.fn()} />
  </div>);
  fireEvent.click(screen.getByText('Continue'));
  expect(screen.getByText(/Check the dates for role 2/)).toBeInTheDocument();
  const second = within(screen.getByRole('group', { name: 'Role 2 dates' }));
  await waitFor(() => expect(second.getByLabelText('Dates')).toHaveFocus());
});

it('explains the keyword at its field and supports selecting or undoing a task', () => {
  render(<Setup initial={empty()} created engine={new Engine()} posting="" back={vi.fn()} finish={vi.fn()} />);
  const field = screen.getByLabelText('What did you do?');
  fireEvent.change(field, { target: { value: 'sales' } });
  expect(field).toHaveAccessibleDescription(/continue with this keyword/);
  expect(field).toHaveValue('sales');
  fireEvent.click(screen.getByText('Prepared sales quotes'));
  expect(field).toHaveValue('Prepared sales quotes');
  fireEvent.click(screen.getByText('Undo last choice'));
  expect(field).toHaveValue('sales');
});

it('places the guidance on the specific invalid work row', async () => {
  const draft = empty();
  draft.name = 'Alex Reed';
  const job = { title: 'Analyst', company: 'Northwind', lines: 'sales', dates: '' };
  draft.jobs = [job, { ...job, lines: 'Prepared reports\nss' }];
  render(<div className="resumeStudio">
    <Setup initial={draft} created engine={new Engine()} posting="" back={vi.fn()} finish={vi.fn()} />
  </div>);
  fireEvent.click(screen.getByText('Continue'));
  const [first, second] = screen.getAllByLabelText('What did you do?');
  await waitFor(() => expect(second).toHaveFocus());
  expect(first).toHaveAttribute('aria-invalid', 'false');
  expect(second).toHaveAccessibleDescription(/Line 2/);
});

it('links errors to the offending field and removes the alert when corrected', async () => {
  render(<div className="resumeStudio">
    <Setup initial={empty()} created engine={new Engine()} posting="" back={vi.fn()} finish={vi.fn()} />
  </div>);
  const next = screen.getByText('Continue');
  const name = screen.getByRole('textbox', { name: 'Full name' });
  const work = screen.getByLabelText('What did you do?');
  expect(work).toHaveAttribute('placeholder', expect.stringContaining('Enter a keyword or task.'));
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(next);
  await waitFor(() => expect(name).toHaveFocus());
  expect(name).toHaveAccessibleDescription('Enter your name.');
  fireEvent.change(name, { target: { value: 'Alex Reed' } });
  fireEvent.click(next);
  expect(work).toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(work, { target: { value: 'sales' } });
  expect(work).toHaveAttribute('aria-invalid', 'false');
  expect(screen.queryByRole('alert')).toBeNull();
});
