import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { empty, plain, type RequestData } from '@/lib/builder-model';
import { Engine } from './local';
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
