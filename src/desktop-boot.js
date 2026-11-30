jQuery.holdReady(true);
// Keep the application module graph's native load order (it has ES cycles).
window.storyleafScope=(async()=>{
    await import('/lib/eventemitter.js');
    await import('/scripts/i18n.js');
    await import('/script.js');
    return import('./desktop-scope.js');
})();