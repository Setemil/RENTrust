import { useEffect } from "react";
import Footer from "./components/Footer";
import Header from "./components/Header";
import PageHead from "./components/PageHead";
import Checks from "./sections/Checks";
import About from "./sections/About";
import Hero from "./sections/Hero";
import Landlords from "./sections/Landlords";
import Steps from "./sections/Steps";

const sheets = [
  { Section: Hero, scale: 200 },
  { Section: Checks, scale: 100 },
  { Section: Steps, scale: 50 },
  { Section: Landlords, scale: 20 },
  { Section: About, scale: 10 },
];

export default function App() {
  // A link to one part of the page from elsewhere (rentrust.ng/#about) lands on that part. The
  // browser can't do it itself: it looks for the part before React has drawn the sheets.
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target) return;
    const land = () => target.scrollIntoView({ behavior: "instant" });
    if (document.readyState === "complete") land();
    else window.addEventListener("load", land, { once: true });
  }, []);

  return (
    <>
      <PageHead path="/" />
      <Header />
      <main>
        {sheets.map(({ Section, scale }, i) => (
          <Section key={i} sheet={{ number: i + 1, total: sheets.length, scale }} />
        ))}
      </main>
      <Footer />
    </>
  );
}
