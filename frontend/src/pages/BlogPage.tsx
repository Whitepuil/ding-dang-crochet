import { useMemo, useState } from 'react';
import type { BlogPost } from '../types';

interface BlogPageProps {
  posts: BlogPost[];
}

export default function BlogPage({ posts }: BlogPageProps) {
  const [category, setCategory] = useState('all');
  const [activePost, setActivePost] = useState<BlogPost | null>(null);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(posts.map((p) => p.category)));
    return ['all', ...unique];
  }, [posts]);

  const filtered = useMemo(() => {
    if (category === 'all') return posts;
    return posts.filter((p) => p.category === category);
  }, [posts, category]);

  return (
    <div className="paper-grain min-h-[75vh]">
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-10">
        <div className="max-w-2xl mb-8">
          <span className="text-xs font-bold uppercase tracking-wider text-secondary">
            Góc chia sẻ kinh nghiệm
          </span>
          <h1 className="font-display text-3xl md:text-4xl font-bold text-on-surface mt-1">
            Blog &amp; Hướng dẫn đan móc
          </h1>
          <p className="text-sm md:text-base text-on-surface-variant mt-2">
            Tổng hợp các bài hướng dẫn mũi móc cơ bản, cách chọn len và chart móc miễn phí từ nhà Ding Dang Crochet.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 mb-8">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-colors ${
                category === cat
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-low text-on-surface-variant hover:text-primary border border-outline-variant/80'
              }`}
            >
              {cat === 'all' ? 'Tất cả bài viết' : cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((post) => (
            <article
              key={post.id}
              className="bg-surface-container-lowest stitch-card rounded-2xl overflow-hidden flex flex-col hover:-translate-y-1 transition-transform"
            >
              <img
                src={
                  post.image_url ||
                  'https://images.unsplash.com/photo-1584992236310-6edddc08acff?auto=format&fit=crop&w=800&q=80'
                }
                alt={post.title}
                className="w-full h-48 object-cover"
              />
              <div className="p-5 flex-1 flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed-variant">
                    {post.category}
                  </span>
                  <span className="text-outline">{post.read_minutes} phút đọc</span>
                </div>
                <h2 className="font-display text-xl font-bold text-on-surface leading-snug">
                  {post.title}
                </h2>
                <p className="text-sm text-on-surface-variant flex-1">{post.excerpt}</p>
                <button
                  type="button"
                  onClick={() => setActivePost(post)}
                  className="inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline pt-2"
                >
                  <span>Đọc bài viết</span>
                  <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {activePost && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActivePost(null)}
        >
          <div
            className="bg-surface max-w-2xl w-full max-h-[85vh] overflow-y-auto rounded-3xl clean-card p-6 md:p-8 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="px-3 py-1 rounded-full bg-secondary-container text-on-secondary-fixed-variant text-xs font-bold">
                {activePost.category} • {activePost.read_minutes} phút đọc
              </span>
              <button
                type="button"
                onClick={() => setActivePost(null)}
                className="p-1.5 rounded-full hover:bg-surface-container"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <h2 className="font-display text-2xl md:text-3xl font-bold text-on-surface">
              {activePost.title}
            </h2>
            {activePost.image_url && (
              <img
                src={activePost.image_url}
                alt={activePost.title}
                className="w-full h-60 object-cover rounded-2xl"
              />
            )}
            <p className="text-sm font-semibold text-on-surface-variant">{activePost.excerpt}</p>
            <div className="text-base text-on-surface leading-relaxed whitespace-pre-line pt-2 border-t border-outline-variant/70">
              {activePost.content}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
