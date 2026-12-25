(function() {
        var path = window.location.pathname;
        if (path === '/' || path === '/privacy' || path === '/terms') {
          document.documentElement.classList.remove('dark');
          document.documentElement.classList.add('light');
          document.documentElement.style.colorScheme = 'light';
        }
      })();
