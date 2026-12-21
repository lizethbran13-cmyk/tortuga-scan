/*
 * Weekly Pi-rat and Torty blog helpers.
 * Works in the browser (window.TortugaBlog) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TortugaBlog = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function posts(blog) {
    var list = blog && Array.isArray(blog.posts) ? blog.posts.slice() : [];
    list.sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || '')) || String(b.weekOf || '').localeCompare(String(a.weekOf || ''));
    });
    return list;
  }

  function latest(blog) {
    return posts(blog)[0] || null;
  }

  function find(blog, id) {
    var list = posts(blog);
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }

  function newsUrls(news) {
    var urls = {};
    ((news && news.reports) || news || []).forEach(function (report) {
      (report.items || []).forEach(function (item) {
        if (item && item.sourceUrl) urls[item.sourceUrl] = true;
        (item.alsoSee || []).forEach(function (extra) {
          if (extra && extra.url) urls[extra.url] = true;
        });
      });
    });
    return urls;
  }

  function sourceFor(post, id) {
    var sources = (post && post.sources) || [];
    for (var i = 0; i < sources.length; i++) if (sources[i] && sources[i].id === id) return sources[i];
    return null;
  }

  return { posts: posts, latest: latest, find: find, newsUrls: newsUrls, sourceFor: sourceFor };
});
