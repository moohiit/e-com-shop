import { Link } from 'react-router-dom'
import {
  FaFacebook,
  FaTwitter,
  FaInstagram,
  FaLinkedin,
  FaGithub,
} from 'react-icons/fa'
import { AUTHOR_NAME, AUTHOR_URL, REPO_URL } from '../../constants/site'

const Footer = () => {
  const currentYear = new Date().getFullYear()

  const footerLinks = [
    {
      title: 'Customer Service',
      links: [
        { name: 'Contact Us', to: '/contact' },
        { name: 'FAQs', to: '/faqs' },
        { name: 'Shipping', to: '/shipping' },
        { name: 'Returns', to: '/returns' },
      ],
    },
    {
      title: 'About',
      links: [
        { name: 'About the project', to: '/about' },
        { name: 'Careers', to: '/careers' },
        { name: 'Terms & Conditions', to: '/terms' },
        { name: 'Privacy Policy', to: '/privacy' },
      ],
    },
  ]

  const socialLinks = [
    { icon: <FaFacebook />, to: 'https://facebook.com/profile.php?id=100008578542979' },
    { icon: <FaTwitter />, to: 'https://twitter.com/mooohiit' },
    { icon: <FaInstagram />, to: 'https://www.instagram.com/m.o.h.i.t.p.a.t.e.l/' },
    { icon: <FaLinkedin />, to: 'https://www.linkedin.com/in/mohit-patel-51338a245' },
    { icon: <FaGithub />, to: 'https://github.com/moohiit' },
  ]

  return (
    <footer className="bg-gray-100 dark:bg-gray-900 text-gray-700 dark:text-gray-300">
      <div className="max-w-7xl mx-auto px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-10">
          {/* Logo and description */}
          <div className="sm:col-span-2 md:col-span-1">
            <Link
              to="/"
              className="text-3xl font-extrabold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent"
            >
              ShopEase
            </Link>
            <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">
              A marketplace demo with shopper, seller and admin sides. The products are samples and
              payments run in test mode.
            </p>
          </div>

          {/* Footer links */}
          {footerLinks.map((section, index) => (
            <div key={index} className="text-center sm:text-left">
              <h3 className="text-md font-semibold mb-4">{section.title}</h3>
              <ul className="space-y-2 text-sm">
                {section.links.map((link, linkIndex) => (
                  <li key={linkIndex}>
                    <Link
                      to={link.to}
                      className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                    >
                      {link.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Contact Info + Socials */}
          <div className="text-center sm:text-left">
            <h3 className="text-md font-semibold mb-4">About this project</h3>
            <ul className="text-sm space-y-2 text-gray-600 dark:text-gray-400">
              <li>
                Built by{' '}
                <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer" className="hover:text-blue-600 dark:hover:text-blue-400 underline underline-offset-2">
                  {AUTHOR_NAME}
                </a>
              </li>
              <li>
                <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="hover:text-blue-600 dark:hover:text-blue-400 underline underline-offset-2">
                  Source code on GitHub
                </a>
              </li>
              <li>
                <Link to="/contact" className="hover:text-blue-600 dark:hover:text-blue-400 underline underline-offset-2">
                  Contact form
                </Link>
              </li>
            </ul>

            <div className="mt-6 ">
              <h3 className="text-md font-semibold mb-3">Find the developer</h3>
              <div className="flex space-x-4 text-xl justify-center sm:justify-start">
                {socialLinks.map((social, index) => (
                  <a
                    key={index}
                    href={social.to}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors "
                  >
                    {social.icon}
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Divider */}
        <div className="border-t border-gray-200 dark:border-gray-700 mt-12 pt-6 text-center text-sm text-gray-500 dark:text-gray-400">
          <p>© {currentYear} ShopEase, a portfolio project. Not a real shop.</p>
          <p className="mt-1">Designed and built by {AUTHOR_NAME}</p>
        </div>
      </div>
    </footer>
  )
}

export default Footer
