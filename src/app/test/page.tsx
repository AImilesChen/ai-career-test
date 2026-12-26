import type {Metadata} from 'next';
import {StartFromPlan} from '@/components/TaskFlow';
export const metadata:Metadata={title:'Career Test Questions',description:'Complete the 40-question AI Career Test.',robots:{index:false,follow:false},alternates:{canonical:'/test'}};
export default async function TestPage({ searchParams }: {searchParams: Promise<{plan?: string;new?:string}>}) {
  const params = await searchParams;
  return <StartFromPlan option={params.plan || ''} fresh={params.plan==='resume' && params.new==='1'}/>;
}
