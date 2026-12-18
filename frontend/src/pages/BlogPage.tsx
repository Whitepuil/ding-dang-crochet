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
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-12 md:py-14">
        <div className="max-w-2xl mb-9">
          <span className="text-xs font-extrabold uppercase tracking-widest text-secondary">
            Góc chia sẻ kinh nghiệm
          </span>
          <h1 className="font-display text-3xl md:text-4xl font-bold text-on-surface mt-1.5">
            Blog &amp; Hướng dẫn đan móc
          </h1>
          <p className="text-sm md:text-base text-on-surface-variant mt-2.5 leading-relaxed">
            Tổng hợp các bài hướng dẫn mũi móc cơ bản, cách chọn len và chart móc miễn phí từ nhà Ding Dang Crochet.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 mb-9">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-4 py-2 rounded-full text-xs font-extrabold transition-all duration-200 ${
                category === cat
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'bg-surface-container-lowest text-on-surface-variant hover:text-primary hover:bg-primary-fixed/50 border border-outline-variant/80'
              }`}
            >
              {cat === 'all' ? 'Tất cả bài viết' : cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {filtered.map((post) => (
            <article
              key={post.id}
              onClick={() => setActivePost(post)}
              className="group cursor-pointer bg-surface-container-lowest stitch-card stitch-card-hover rounded-2xl overflow-hidden flex flex-col"
            >
              <div className="overflow-hidden bg-surface-container-low">
                <img
                  src={
                    post.image_url ||
                    'https://images.unsplash.com/photo-1584992236310-6edddc08acff?auto=format&fit=crop&w=800&q=80'
                  }
                  alt={post.title}
                  className="w-full h-52 object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col gap-3">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="px-3 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed-variant">
                    {post.category}
                  </span>
                  <span className="text-outline">{post.read_minutes} phút đọc</span>
                </div>
                <h2 className="font-display text-xl font-bold text-on-surface leading-snug group-hover:text-primary transition-colors duration-200">
                  {post.title}
                </h2>
                <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                  {post.excerpt}
                </p>
                <div className="pt-2 border-t border-outline-variant/50">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePost(post);
                    }}
                    className="inline-flex items-center gap-1.5 text-sm font-extrabold text-primary"
                  >
                    <span>Đọc bài viết</span>
                    <span className="material-symbols-outlined text-[18px] transition-transform duration-200 group-hover:translate-x-1">
                      arrow_forward
                    </span>
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {activePost && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActivePost(null)}
        >
          <div
            className="bg-surface-container-lowest max-w-2xl w-full max-h-[86vh] overflow-y-auto rounded-3xl clean-card p-6 md:p-9 space-y-5 shadow-craft-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="px-3.5 py-1 rounded-full bg-secondary-container text-on-secondary-fixed-variant text-xs font-extrabold">
                {activePost.category} • {activePost.read_minutes} phút đọc
              </span>
              <button
                type="button"
                aria-label="Đóng bài viết"
                onClick={() => setActivePost(null)}
                className="p-2 rounded-full text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <h2 className="font-display text-2xl md:text-3xl font-bold text-on-surface leading-tight">
              {activePost.title}
            </h2>
            {activePost.image_url && (
              <img
                src={activePost.image_url}
                alt={activePost.title}
                className="w-full h-64 object-cover rounded-2xl border border-outline-variant/50"
              />
            )}
            <p className="text-sm font-bold text-on-surface-variant leading-relaxed">
              {activePost.excerpt}
            </p>
            <div className="text-base text-on-surface leading-[1.8] whitespace-pre-line pt-4 border-t border-outline-variant/65">
              {activePost.content}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
