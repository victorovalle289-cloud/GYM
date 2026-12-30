self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : { title: 'TITAN SPORT', message: 'Nueva notificación' };
  event.waitUntil(
    self.registration.showNotification(data.title || 'TITAN SPORT', {
      body: data.message || '',
      icon: '/assets/titan-athletes-hero.png',
      badge: '/assets/titan-athletes-hero.png'
    })
  );
});
