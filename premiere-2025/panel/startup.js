(function(){
  function fail(error){
    var notice=document.getElementById('startupNotice');
    if(notice){notice.style.display='block';notice.textContent='Legenda Studio could not start.\n'+String(error && (error.message || error) || 'Unknown error');}
  }
  window.LegendaStartup={fail:fail,done:function(){var n=document.getElementById('startupNotice');if(n)n.style.display='none';}};
  window.addEventListener('error',function(event){if(event.message || event.error)fail(event.error || event.message);});
  window.addEventListener('unhandledrejection',function(event){fail(event.reason);});
})();
