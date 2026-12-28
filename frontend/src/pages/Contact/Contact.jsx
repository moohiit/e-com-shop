import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { useSendContactMessageMutation } from '../../features/auth/authApi';
import { AUTHOR_NAME, AUTHOR_URL, REPO_URL } from '../../constants/site';


function Contact() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
  });

  const [submitted, setSubmitted] = useState(false);
  const [sendMessage, { isLoading }] = useSendContactMessageMutation();

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      const response = await sendMessage(formData).unwrap();

      if (response.success) {
        setSubmitted(true);
        toast.success('Message sent successfully!');
        setFormData({ name: '', email: '', subject: '', message: '' });
      } else {
        toast.error(response.message || 'Failed to send message.');
      }
    } catch (error) {
      console.error('Error sending message:', error);
      toast.error(error?.data?.message || 'Something went wrong!');
    }
  };

  return (
    <div className="bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 min-h-screen">
      {/* Hero Section */}
      <section className="px-6 py-16 text-center">
        <h1 className="text-4xl font-bold mb-4">Get in Touch</h1>
        <p className="max-w-2xl mx-auto text-lg text-gray-600 dark:text-gray-300">
          Found a bug, have a question about how something is built, or want to talk about work? Send a message with the form.
        </p>
      </section>

      {/* Contact Info + Form */}
      <section className="px-6 pb-16 max-w-6xl mx-auto grid md:grid-cols-2 gap-12">
        {/* Contact Info */}
        <div>
          <h2 className="text-2xl font-semibold mb-4">About this site</h2>
          <div className="space-y-4 text-gray-600 dark:text-gray-300">
            <p>
              ShopEase is a portfolio project built by{' '}
              <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">
                {AUTHOR_NAME}
              </a>
              . It is not a real shop: the products are samples, payments run in test mode and nothing is shipped.
            </p>
            <p>
              There is no support phone line or office. The form on this page is the way to get in touch, and it goes
              straight to the developer.
            </p>
            <p>
              The source code is on{' '}
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">
                GitHub
              </a>
              , where issues are welcome too.
            </p>
          </div>
        </div>

        {/* Contact Form */}
        <form onSubmit={handleSubmit} className="bg-gray-50 dark:bg-gray-800 p-6 rounded-xl shadow space-y-4">
          <h2 className="text-2xl font-semibold mb-2">Send Us a Message</h2>

          {submitted && (
            <p className="text-green-600 dark:text-green-400 font-medium">
              Thanks, your message has been sent.
            </p>
          )}

          <input
            type="text"
            name="name"
            placeholder="Your Name"
            value={formData.name}
            onChange={handleChange}
            required
            className="w-full p-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 rounded"
          />

          <input
            type="email"
            name="email"
            placeholder="Your Email"
            value={formData.email}
            onChange={handleChange}
            required
            className="w-full p-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 rounded"
          />

          <input
            type="text"
            name="subject"
            placeholder="Subject"
            value={formData.subject}
            onChange={handleChange}
            required
            className="w-full p-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 rounded"
          />

          <textarea
            name="message"
            placeholder="Your Message"
            rows="5"
            value={formData.message}
            onChange={handleChange}
            required
            className="w-full p-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 rounded"
          />

          <button
            type="submit"
            disabled={isLoading}
            className="px-6 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition disabled:opacity-50"
          >
            {isLoading ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      </section>
    </div>
  );
}

export default Contact;
