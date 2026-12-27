import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PricingCards } from '../PricingCards';
import { Membership } from './Membership';

const access = { enabled:true, signedIn:true, active:false, canManage:false };
const active = { ...access, active:true, canManage:true, until:1801008000, scans:48, edits:16 };
function fixture(data:object) {
  const fetcher=vi.fn().mockImplementation(async (_path:string,options:RequestInit) =>
    options.method==='POST'?Response.json({url:'https://untrusted.example/'}):Response.json(data));
  vi.stubGlobal('fetch',fetcher);
  return fetcher;
}
afterEach(()=>{cleanup();vi.unstubAllGlobals()});

it('preserves the report checkout selection and distinguishes recurring access from a one-time purchase',async()=>{
  fixture({...access,signedIn:false});
  render(<PricingCards pro assessmentId="a & b"/>);
  expect(await screen.findByRole('link',{name:'Sign in to subscribe'})).toHaveAttribute('href','/v1/auth/google/start?return_to=%2Fpricing');
  expect(screen.getByRole('link',{name:'Get my report'})).toHaveAttribute('href','/checkout?plan=report&assessment_id=a%20%26%20b');
  expect(screen.getByText(/Renews monthly until canceled/)).toBeInTheDocument();
  expect(screen.queryByText('Resume Direction Pack')).not.toBeInTheDocument();
});
it('sends the approved upgrade and originating scan and rejects an unverified checkout link',async()=>{
  const fetcher=fixture({...access,upgrade:'eligible'});
  render(<Membership scan="demo"/>);
  fireEvent.click(await screen.findByRole('button',{name:'Subscribe · $10 today'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unverified payment link');
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({action:'subscribe',upgrade:'eligible',scan:'demo'});
  expect(screen.getByText(/Then \$19.99\/month/)).toBeInTheDocument();
});
it('offers an included report and management instead of a second subscription',async()=>{
  fixture(active);
  render(<PricingCards pro/>);
  expect(await screen.findByText('Use included report')).toHaveAttribute('href','/workspace?tab=membership');
  expect(screen.getByRole('link',{name:'Manage membership'})).toHaveAttribute('href','/workspace?tab=membership');
  expect(screen.queryByText(/Subscribe ·/)).not.toBeInTheDocument();
});
it('requires explicit confirmation and preserves the current state on failure',async()=>{
  const fetcher=fixture(active);
  render(<Membership/>);
  fireEvent.click(await screen.findByRole('button',{name:'Cancel at period end'}));
  expect(screen.queryByRole('progressbar',{name:'Resume scans left'})).toBeNull();
  expect(screen.getByRole('progressbar',{name:'AI edits left'})).toHaveAttribute('value','16');
  fireEvent.click(screen.getByText('Go back'));
  expect(fetcher).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Cancel at period end'));
  fireEvent.click(screen.getByText('Confirm cancellation'));
  await screen.findByRole('alert');
  expect(JSON.parse(fetcher.mock.calls[1][1].body).action).toBe('cancel');
  expect(screen.getByText('Active')).toBeInTheDocument();
});
it('allows retry after network failure and resumes the original checkout only',async()=>{
  const fetcher=fixture({...access,state:'pending',scan:'prior'});
  fetcher.mockRejectedValueOnce(Error());
  render(<Membership scan="new"/>);
  fireEvent.click(await screen.findByText('Try again'));
  fireEvent.click(await screen.findByText('Resume checkout'));
  await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(3));
  expect(JSON.parse(fetcher.mock.calls[2][1].body).scan).toBe('prior');
  await screen.findByRole('alert');
});
