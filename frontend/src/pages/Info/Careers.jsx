import { Link } from "react-router-dom";
import InfoPage, { Section } from "./InfoPage";
import { AUTHOR_NAME, AUTHOR_URL, REPO_URL } from "../../constants/site";

const linkClass = "text-blue-600 dark:text-blue-400 hover:underline";

const Careers = () => (
  <InfoPage
    title="Careers"
    subtitle="ShopEase is a portfolio project, so there is no company behind it and nothing to apply for here."
  >
    <Section heading="Hiring a developer?">
      <p>
        The store was designed and built by{" "}
        <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
          {AUTHOR_NAME}
        </a>
        , a full-stack developer. His site has his other work and how to reach him, and the code for
        this project is on{" "}
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
          GitHub
        </a>
        .
      </p>
      <p>
        You can also write through the{" "}
        <Link to="/contact" className={linkClass}>
          contact form
        </Link>
        .
      </p>
    </Section>

    <Section heading="Want to see the seller side?">
      <p>
        Open the login page and choose the seller demo, or apply for a seller account of your own.
      </p>
      <Link
        to="/sell-on-shopease"
        className="inline-block mt-2 bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-lg font-medium transition-colors"
      >
        Apply as a Seller
      </Link>
    </Section>
  </InfoPage>
);

export default Careers;
