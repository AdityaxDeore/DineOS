import { CustomerMenuClient } from '@/components/customer/CustomerMenuClient';

export const dynamic = 'force-dynamic';

export default async function CustomerMenuPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const { slug } = await searchParams;
  return <CustomerMenuClient initialSlug={slug} />;
}
