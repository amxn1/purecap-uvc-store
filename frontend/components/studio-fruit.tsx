import type { CSSProperties } from "react";

export const editions = [
  { name: "One", color: "#89977d", fruit: "avocado", copy: "An insulated steel bottle for everyday refills, with a rechargeable UV-C cap." },
  { name: "Pro", color: "#567289", fruit: "blueberry", copy: "A 750 mL steel bottle for longer days away from home." },
  { name: "Mini", color: "#dcb457", fruit: "lemon", copy: "A compact 350 mL bottle that fits in your everyday bag." },
  { name: "Go", color: "#ae737d", fruit: "strawberry", copy: "A slim 500 mL bottle for the commute and the gym." },
] as const;

export type Fruit = typeof editions[number]["fruit"];

export function finishFruit(name: string, fallback: Fruit): Fruit {
  if (/blue|slate/i.test(name)) return "blueberry";
  if (/yellow|gold/i.test(name)) return "lemon";
  if (/rose|pink|red/i.test(name)) return "strawberry";
  if (/green|mint/i.test(name)) return "avocado";
  return fallback;
}

// The four corners share a single source photo per finish and viewport.
export function FloatingFruit({ fruit, previous }: { fruit: Fruit; previous?: Fruit }) {
  return (
    <div className="pc-photos" aria-hidden="true">
      {editions.filter(({ fruit: name }) => name === fruit || name === previous).map(({ fruit: name }) => (
        <div className="pc-orchard" key={name} data-fruit={name} data-active={name === fruit} style={{
          "--orchard": `url(/images/${name}-orchard.webp)`,
          "--orchard-mobile": `url(/images/${name}-mobile.webp)`,
        } as CSSProperties}>
          <span className="pc-fruit pc-upper-left" />
          <span className="pc-fruit pc-upper-right" />
          <span className="pc-fruit pc-lower-left" />
          <span className="pc-fruit pc-lower-right" />
        </div>
      ))}
    </div>
  );
}
