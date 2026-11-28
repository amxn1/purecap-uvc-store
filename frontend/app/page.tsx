import { BottleHeroSlider } from "@/components/bottle-hero-slider";
import { listProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { data } = await listProducts("sort=featured&limit=8");
  return <BottleHeroSlider initialProducts={data} />;
}
