import { useEffect, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);

/**
 * The landing page's motion, all tied to scrolling:
 * - smooth scrolling (Lenis), anchor links included
 * - `[data-reveal]` elements rise out of a blur as they enter; `[data-stagger]` reveals its children in turn
 * - `[data-count]` numbers count up to their (real) value, keeping `data-decimals` places
 * - the "how it works" line draws itself and lights each step as you pass it
 * - the dashboard preview tilts up into place
 * - the hero's copy drifts away and `onHeroProgress` (0–1) moves the 3D camera
 * Visitors who asked for reduced motion get the page as it is: native scrolling, nothing animated.
 */
export function useLandingMotion(root: RefObject<HTMLElement | null>, onHeroProgress: (progress: number) => void) {
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const lenis = new Lenis({ duration: 1.15, smoothWheel: true, anchors: { offset: -80 } });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((item) => {
        gsap.from(item, {
          y: 48,
          opacity: 0,
          filter: "blur(10px)",
          duration: 1.2,
          ease: "expo.out",
          scrollTrigger: { trigger: item, start: "top 88%" },
        });
      });

      gsap.utils.toArray<HTMLElement>("[data-stagger]").forEach((group) => {
        gsap.from(group.children, {
          y: 40,
          opacity: 0,
          filter: "blur(8px)",
          duration: 1,
          ease: "expo.out",
          stagger: 0.08,
          scrollTrigger: { trigger: group, start: "top 85%" },
        });
      });

      gsap.utils.toArray<HTMLElement>("[data-count]").forEach((num) => {
        const target = Number(num.dataset.count);
        const decimals = Number(num.dataset.decimals ?? 0);
        const value = { n: 0 };
        gsap.to(value, {
          n: target,
          duration: 1.6,
          ease: "power3.out",
          scrollTrigger: { trigger: num, start: "top 90%" },
          onUpdate: () => {
            num.textContent = value.n.toFixed(decimals);
          },
        });
      });

      const how = el.querySelector<HTMLElement>(".how");
      if (how) {
        gsap.fromTo(
          ".how-line-fill",
          { scaleX: 0 },
          { scaleX: 1, ease: "none", scrollTrigger: { trigger: how, start: "top 70%", end: "bottom 65%", scrub: 0.6 } },
        );
        gsap.utils.toArray<HTMLElement>(".how-step").forEach((step) => {
          ScrollTrigger.create({ trigger: step, start: "top 72%", toggleClass: { targets: step, className: "lit" } });
        });
      }

      const preview = el.querySelector(".preview-frame");
      if (preview) {
        gsap.fromTo(
          preview,
          { rotateX: 22, y: 90, scale: 0.9, opacity: 0.4 },
          { rotateX: 0, y: 0, scale: 1, opacity: 1, ease: "none", scrollTrigger: { trigger: preview, start: "top 95%", end: "top 35%", scrub: 0.8 } },
        );
      }

      const hero = el.querySelector(".lhero");
      if (hero) {
        ScrollTrigger.create({
          trigger: hero,
          start: "top top",
          end: "bottom top",
          scrub: true,
          onUpdate: (self) => onHeroProgress(self.progress),
        });
        gsap.to(".lhero-copy", {
          y: -140,
          opacity: 0,
          ease: "none",
          scrollTrigger: { trigger: hero, start: "top top", end: "70% top", scrub: true },
        });
      }
    }, el);

    return () => {
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [root, onHeroProgress]);
}
