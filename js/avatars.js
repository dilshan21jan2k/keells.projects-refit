/* ============================================================
   RE-FIT — Avatar library (classic script, no module needed)
   Uses the supplied flat-illustrated PNG avatar set
   (assets/avatars/av1.png .. av20.png).

   window.RF_AVATARS        -> { av1: '<img…>', … }
   window.RF_AVATAR_ORDER   -> ['av1', … 'av20']
   window.rfAvatar(id,size) -> html string (handles legacy ids)
   window.rfAvatarSrc(id)   -> the image src for an id
   ============================================================ */
(function(){
  var COUNT = 20;
  var BASE = 'assets/avatars/';
  var ORDER = [];
  for (var i=1;i<=COUNT;i++) ORDER.push('av'+i);

  function srcFor(id){
    if (id && /^av(\d+)$/.test(id)){
      var n = parseInt(id.slice(2),10);
      if (n>=1 && n<=COUNT) return BASE+'av'+n+'.png';
    }
    /* legacy / custom / unknown id -> deterministic pick from the set */
    var s = String(id||''), h = 0;
    for (var k=0;k<s.length;k++) h = (h*31 + s.charCodeAt(k)) & 0x7fffffff;
    return BASE+'av'+((h % COUNT)+1)+'.png';
  }
  function rfAvatar(id, size){
    var src = srcFor(id);
    return '<span class="rf-av-wrap" style="display:block;position:relative;width:100%;height:100%;'
         + 'border-radius:inherit;overflow:hidden;background:#e7efe9">'
         + '<img src="'+src+'" alt="" class="rf-av-img" '
         + 'style="position:absolute;left:7%;bottom:1%;width:86%;height:86%;'
         + 'object-fit:contain;object-position:bottom center;display:block" '
         + 'onerror="this.style.opacity=0"></span>';
  }
  var RF_AVATARS = {};
  ORDER.forEach(function(id){ RF_AVATARS[id] = rfAvatar(id); });

  window.RF_AVATARS = RF_AVATARS;
  window.RF_AVATAR_ORDER = ORDER;
  window.rfAvatar = rfAvatar;
  window.rfAvatarSrc = srcFor;
})();
