import { notFound } from 'next/navigation';
import { StoreCart } from '@/preview/areas/store/cart';
import { StoreList } from '@/preview/areas/store/list';
import { StoreProduct } from '@/preview/areas/store/product';
import { products } from '@/preview/business/data';

export default async function ShopScreen({ params }: { params: Promise<{ screen: string }> }) {
  const { screen } = await params;
  if (screen === 'list') return <StoreList />;
  if (screen === 'cart') return <StoreCart />;
  const product = products.find(({ id }) => id === screen);
  if (!product) notFound();
  return <StoreProduct key={product.id} id={product.id} />;
}
