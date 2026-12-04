import { BottleHeroSlider } from "@/components/bottle-hero-slider";
import { getHomeContent, listProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [{ data }, homeContent] = await Promise.all([
    listProducts("sort=featured&limit=8"),
    getHomeContent(),
  ]);
  return <BottleHeroSlider initialProducts={data} homeContent={homeContent} />;
}
