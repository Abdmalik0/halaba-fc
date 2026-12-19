/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-53feb3a3'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "index.html",
    "revision": "fde196edc5af0e48d48bc64e48fbfa25"
  }, {
    "url": "offline.html",
    "revision": "0e43b7c85a772bc5f74b9beb37e41ef0"
  }, {
    "url": "manifest.webmanifest",
    "revision": "e1b88a5d5e591b983452a2b34416c6db"
  }, {
    "url": "favicon.png",
    "revision": "de432632042440b9940581ef078fd748"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "f0eecc834ba9d860cb2134b714b54f8f"
  }, {
    "url": "icon.svg",
    "revision": "b42375b19c6a74e6ee59da8ec9b7f9bd"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "76d94933dc316aa08609a29edc975498"
  }, {
    "url": "pwa-512x512.png",
    "revision": "aa2a43fb858326ee2a13c0d0f48f66b0"
  }, {
    "url": "pwa-192x192.png",
    "revision": "1df0ad1424e46b21045d1027e8f9304c"
  }, {
    "url": "data/club-static.json",
    "revision": "87045d7d00639b301565977ea5ac98c6"
  }, {
    "url": "assets/index-DvZ4mLwr.css",
    "revision": null
  }, {
    "url": "assets/index-BX-IBXZ6.js",
    "revision": null
  }, {
    "url": "assets/index-B5pYordH.js",
    "revision": null
  }, {
    "url": "assets/vendor-react-DHZNcVug.js",
    "revision": null
  }, {
    "url": "images/halaba-crest-260.webp",
    "revision": "71fbbce352a9e59126cfb7a40ab4cfd9"
  }, {
    "url": "images/halaba-stadium-real-mobile.webp",
    "revision": "f5f775c6eaabfba377b46a542c40fca7"
  }, {
    "url": "images/halaba-stadium-real.webp",
    "revision": "3ef81be713cd1e40e94408283befc004"
  }, {
    "url": "images/halaba_stadium_hero_mobile.webp",
    "revision": "f5f775c6eaabfba377b46a542c40fca7"
  }, {
    "url": "images/halaba_stadium_hero.webp",
    "revision": "3ef81be713cd1e40e94408283befc004"
  }, {
    "url": "assets/aistudio/Halaba_stadium_7099f5cf.jpeg",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "f0eecc834ba9d860cb2134b714b54f8f"
  }, {
    "url": "favicon-96x96.png",
    "revision": "f15bafcba1af3cd9ff5a2f00273bf7d8"
  }, {
    "url": "favicon.ico",
    "revision": "a51d55a969ede902acf44326292d28f2"
  }, {
    "url": "favicon.png",
    "revision": "de432632042440b9940581ef078fd748"
  }, {
    "url": "icon.svg",
    "revision": "b42375b19c6a74e6ee59da8ec9b7f9bd"
  }, {
    "url": "pwa-192x192.png",
    "revision": "1df0ad1424e46b21045d1027e8f9304c"
  }, {
    "url": "pwa-512x512.png",
    "revision": "aa2a43fb858326ee2a13c0d0f48f66b0"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "76d94933dc316aa08609a29edc975498"
  }, {
    "url": "manifest.webmanifest",
    "revision": "e1b88a5d5e591b983452a2b34416c6db"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api/, /\/sitemap\.xml$/i, /\/robots\.txt$/i]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/\/data\/.*\.json(?:\?.*)?$/i, new workbox.StaleWhileRevalidate({
    "cacheName": "static-club-data-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 20,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/\/api\/club-badge/i, new workbox.CacheFirst({
    "cacheName": "league-badges-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 120,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/\/api\/(?:static-data\.json|club-settings|players|staff|sponsors|news)(?:\?.*)?$/i, new workbox.StaleWhileRevalidate({
    "cacheName": "club-static-api-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 60,
      maxAgeSeconds: 604800
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/\/api\/(?:standings|fixtures)\/live/i, new workbox.NetworkFirst({
    "cacheName": "league-feed-cache",
    "networkTimeoutSeconds": 5,
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 50,
      maxAgeSeconds: 604800
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/\/api\/(?:standings|matches|products)(?:\?.*)?$/i, new workbox.NetworkFirst({
    "cacheName": "club-api-cache",
    "networkTimeoutSeconds": 5,
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 60,
      maxAgeSeconds: 604800
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/images\.unsplash\.com\/.*/i, new workbox.StaleWhileRevalidate({
    "cacheName": "unsplash-images-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 50,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
