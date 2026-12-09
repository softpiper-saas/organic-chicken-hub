import { getBlogPosts } from '@/lib/blogs';
import { BlogCard } from '@/components/blog-card';

const title = 'Chicken Buying and Food Safety Guides';
const description = 'Practical guides to comparing chicken prices, checking organic claims, and handling chicken safely in Bangladesh.';

export const metadata = {
  title,
  description,
  alternates: { canonical: '/blog' },
  openGraph: { title, description, url: '/blog', type: 'website', images: ['/opengraph-image'] },
  twitter: { card: 'summary_large_image', title, description },
};

export default function BlogPage() {
  const posts = getBlogPosts();

  return (
    <div className="container mx-auto py-12 px-4 md:px-6">
      <div className="flex flex-col items-center text-center space-y-4 mb-12">
        <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight lg:text-6xl bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent">
          Our Blog
        </h1>
        <p className="text-xl text-muted-foreground max-w-[700px]">
          Guides to comparing prices, checking organic claims, and handling chicken safely.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        {posts.map((post) => (
          <BlogCard key={post.slug} post={post} />
        ))}
      </div>
    </div>
  );
}
