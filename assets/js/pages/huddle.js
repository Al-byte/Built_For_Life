/**
 * BFL page module: huddle
 * Member and guest interactions.
 */
import { initializeNavigation } from '../navigation.js';
import { byId as el, escapeHtml, cloneData as copy, showToast } from '../common.js';
import { readJson, writeJson, member, enrollment, enrollmentError, nameInitials } from '../member-store.js';
import { supabase } from '../supabase-client.js';

initializeNavigation('huddle');

(async () => {
  'use strict';
  const notice = document.querySelector('.bfl-huddle-alert span');
  if (enrollmentError || (member && !enrollment)) {
    notice.textContent = 'Your Huddle could not be loaded. Refresh to try again.';
    return;
  }
  notice.textContent = member
    ? `Practice conversations are saved in ${enrollment.student_name}’s portal.`
    : 'Guest mode. Practice conversations stay in this browser. ';
  if (!member) {
    const link = document.createElement('a');
    link.href = 'account.html';
    link.textContent = 'Sign in to your member account';
    notice.append(link);
    document.querySelector('.bfl-avatar').textContent = 'G';
  }
  const STORAGE_KEY = 'bfl-huddle-prototype-v1';
  const defaultPosts = [
    {
      id:'welcome',author:'Coach Rodney',role:'Program director · 2 days ago',category:'announcements',
      title:'Welcome to the Built For Life community',
      body:'This is a place to grow together. Share your effort, celebrate someone else, and ask for support.\nOur standard: be respectful, protect each other’s privacy, and show up with purpose.',
      likes:8,liked:false, replies:[{author:'Demo parent',text:'Love the focus on effort and accountability. Ready for this week!'}]
    },
    {
      id:'weekly',author:'Coach Rodney',role:'Program director · Yesterday',category:'weekly-challenge',
      title:'What does showing up look like this week?',
      body:'A gift is a starting point. Production is what you do with it. Share one small action you will repeat this week to put your gifts to work.',
      likes:5,liked:false,replies:[]
    }
  ];


let posts = copy(defaultPosts), activeFilter = 'all', openReplyId = null;
  try {
    const saved = readJson(STORAGE_KEY);
    if (Array.isArray(saved) && saved.every(p => p && typeof p.id === 'string' && typeof p.title === 'string' && Array.isArray(p.replies))) {
      posts = saved;
      for (const post of member ? [] : posts) {
        if (post.id.startsWith('demo-')) {
          if (['You', 'Jordan Carter', 'Guest'].includes(post.author)) post.author = 'Guest';
          post.role = 'Guest';
        }
        for (const reply of post.replies) {
          if (['You', 'Jordan Carter', 'Guest'].includes(reply.author)) reply.author = 'Guest';
        }
      }
    }
  } catch(_) { /* Storage may be disabled; in-memory mode still works. */ }
  let saving = false;
  let featuredId = 'weekly';
  const originalPrompt = el('bflWeeklyConversationTitle').textContent;
  const originalDescription = el('bflWeeklyConversationTitle').nextElementSibling.textContent;
  let publications = [];
  let feedVersion;
  function addPublications() {
    const featured = publications.map(item => {
      const id = 'coach-' + item.id;
      return posts.find(post => post.id === id) || {id, author:'Built For Life coaching team',
        role:'Coach', category:item.kind, title:item.title, body:item.body, likes:0, replies:[]};
    });
    posts = [...featured, ...posts.filter(post => !featured.some(item => item.id === post.id))];
  }
  async function readFeed() {
    const [feed, content] = await Promise.all([
      supabase.from('member_records').select('version,value').eq('student_id', enrollment.id)
        .eq('section','huddle_practice').maybeSingle(),
      supabase.from('current_coach_publications').select('id,kind,title,body,revision')
        .in('kind',['announcements','weekly-challenge'])
    ]);
    if (feed.error || content.error) throw new Error();
    posts = feed.data?.value || copy(defaultPosts);
    publications = content.data;
    feedVersion = feed.data?.version || 'welcome';
    addPublications();
    const weekly = publications.find(item => item.kind === 'weekly-challenge');
    featuredId = weekly ? 'coach-' + weekly.id : 'weekly';
    el('bflWeeklyConversationTitle').textContent = weekly?.title ?? originalPrompt;
    el('bflWeeklyConversationTitle').nextElementSibling.textContent = weekly?.body ?? originalDescription;
  }
  async function markDisplayedFeedRead() {
    const token = [feedVersion,...['announcements','weekly-challenge'].map(kind =>
      publications.find(item => item.kind === kind)?.revision)].filter(Boolean).join(':');
    // Update only the snapshot rendered here, even if another device has posted since.
    const {error} = await supabase.rpc('mark_huddle_read', {p_student:enrollment.id,p_token:token});
    if (error) toast('Your Huddle read status could not be saved.');
    else document.dispatchEvent(new Event('bfl-huddle-read'));
  }
  let pending = null;
  async function saveAction(action, postId, data) {
    if (saving) return false;
    saving = true;
    const signature = JSON.stringify([action, postId, data]);
    if (pending?.signature !== signature) pending = {signature, id: crypto.randomUUID()};
    try {
      if (member) {
        const result = await supabase.rpc('huddle_action', {
          p_student: enrollment.id, p_action: action, p_post: postId ?? pending.id,
          p_data: action === 'reply' ? {...data, id: pending.id} : data
        });
        if (result.error || !Array.isArray(result.data)) throw new Error();
        posts = result.data;
        await readFeed();
        render();
        await markDisplayedFeedRead();
      } else {
        const next = copy(posts);
        const post = next.find(p => p.id === postId);
        if (action === 'post') {
          next.unshift({id: 'demo-' + pending.id, author:'Guest', role:'Guest', ...data, likes:0, liked:false, replies:[]});
        } else if (action === 'reply') {
          post.replies.push({author:'Guest', text:data.body});
        } else {
          post.likes += Number(data.active) - Number(Boolean(post.liked));
          post.liked = data.active;
        }
        if (!await writeJson(STORAGE_KEY, next)) throw new Error();
        posts = next;
      }
      pending = null;
      return true;
    } catch {
      toast('Your change could not be confirmed. Please try again.');
      return false;
    } finally { saving = false; }
  }
  const encouraged = post => member ? Boolean(post.reactors?.includes(member.id)) : Boolean(post.liked);
  const toast = message => showToast(el('bflHuddleToast'), { messageElement: el('bflHuddleToastText'), message, delay: 2800 });
  function categoryLabel(kind) { return kind==='announcements'?'Announcements':kind==='weekly-challenge'?'Weekly challenge':'Conversation'; }
  function render() {
    document.querySelectorAll('.bfl-huddle-tab').forEach(tab => {
      const on = tab.dataset.filter===activeFilter;
      tab.setAttribute('aria-selected', String(on)); tab.tabIndex=on?0:-1;
    });
    const subset = activeFilter==='all'?posts:posts.filter(p=>p.category===activeFilter);
    el('bflPostList').innerHTML = subset.length ? subset.map(post => {
      const isCoach = post.id.startsWith('coach-') || defaultPosts.some(seed => seed.id === post.id);
      const safeId=escapeHtml(post.id);
      const replies=Array.isArray(post.replies)?post.replies:[];
      const replyTitle=replies.length===1?'1 Reply':`${replies.length} Replies`;
      const category=post.category==='announcements'?'announcements':post.category==='weekly-challenge'?'weekly-challenge':'general';
      return `<article class="bfl-huddle-post" id="bfl-post-${safeId}">
        <div class="bfl-huddle-post-header">
          <div class="bfl-huddle-author"><span class="bfl-huddle-author-avatar ${isCoach?'':'member'}" aria-hidden="true">${isCoach ? 'BFL' : (member ? escapeHtml(nameInitials(post.author)) : 'G')}</span>
            <div><p class="bfl-huddle-author-name">${escapeHtml(post.author)}</p><p class="bfl-huddle-author-meta">${escapeHtml(post.role)}</p></div></div>
          <span class="bfl-huddle-tag ${category==='weekly-challenge'?'challenge':category==='general'?'general':''}">${categoryLabel(category)}</span>
        </div>
        <h2>${escapeHtml(post.title)}</h2>
        <p class="bfl-huddle-body">${escapeHtml(post.body)}</p>
        ${post.id==='welcome' && replies.length?`<div class="bfl-huddle-reply-preview"><strong>${escapeHtml(replies[0].author)}</strong><p>${escapeHtml(replies[0].text)}</p></div>`:''}
        <div class="bfl-huddle-post-actions">
          <button class="bfl-huddle-reaction" type="button" data-action="like" data-id="${safeId}" aria-pressed="${encouraged(post)}" aria-label="${encouraged(post)?'Remove encouragement from':'Encourage'} ${escapeHtml(post.title)}"><i class="bi bi-${encouraged(post)?'heart-fill':'heart'}" aria-hidden="true"></i><span>${Math.max(0,Number(post.likes)||0)} Encouraged</span></button>
          <button class="bfl-huddle-reply-link" type="button" data-action="reply" data-id="${safeId}" aria-expanded="${openReplyId===post.id?'true':'false'}"><i class="bi bi-chat" aria-hidden="true"></i><span>${replyTitle} · Add yours</span></button>
        </div>
        ${openReplyId===post.id?`<div class="bfl-huddle-replies" id="bflReplies-${safeId}">
          <div class="bfl-huddle-replies-list">${replies.map(reply=>`<div class="bfl-huddle-reply-preview"><strong>${escapeHtml(reply.author)}</strong><p>${escapeHtml(reply.text)}</p></div>`).join('')||'<p class="small text-secondary mb-0">Be the first to reply.</p>'}</div>
          <form class="bfl-huddle-reply-form" data-action="submit-reply" data-id="${safeId}">
            <label for="bflReplyInput-${safeId}">Add a supportive reply</label>
            <textarea id="bflReplyInput-${safeId}" name="reply" required minlength="2" maxlength="700" placeholder="Write a thoughtful response..."></textarea>
            <button class="bfl-huddle-dark-button" type="submit">Post reply <i class="bi bi-arrow-right" aria-hidden="true"></i></button>
          </form>
        </div>`:''}
      </article>`;
    }).join('') : '<div class="bfl-huddle-empty"><i class="bi bi-chat-dots fs-2 d-block mb-2"></i>No conversations in this category yet.</div>';
  }
  function setFilter(value) {activeFilter=value;openReplyId=null;render();}
  document.querySelectorAll('.bfl-huddle-tab').forEach(tab => tab.addEventListener('click',()=>setFilter(tab.dataset.filter)));
  el('bflPostList').addEventListener('click', async event => {
    const button=event.target.closest('button[data-action]'); if(!button) return;
    const post=posts.find(p=>p.id===button.dataset.id); if(!post) return;
    if(button.dataset.action==='like' && await saveAction('encourage', post.id, {active: !encouraged(post)})) render();
    if(button.dataset.action==='reply') { openReplyId=openReplyId===post.id?null:post.id;render(); if(openReplyId)el('bflReplyInput-'+post.id)?.focus(); }
  });
  el('bflPostList').addEventListener('submit', async event => {
    const form=event.target.closest('form[data-action="submit-reply"]'); if(!form)return;
    event.preventDefault();if(!form.reportValidity())return;
    const post=posts.find(p=>p.id===form.dataset.id);if(!post)return;
    const response=form.elements.reply.value.trim();if(response.length<2)return;
    if (!await saveAction('reply',post.id,{body:response})) return;
    render();
    el('bfl-post-'+post.id)?.scrollIntoView({behavior:'smooth',block:'nearest'});toast('Reply added.');
  });
  el('bflPostForm').addEventListener('submit', async event => {
    event.preventDefault();const form=event.currentTarget;if(!form.reportValidity())return;
    const title=el('bflPostTitle').value.trim(),body=el('bflPostBody').value.trim();
    if(title.length<3||body.length<5)return;
    const category=el('bflPostCategory').value==='weekly-challenge'?'weekly-challenge':'general';
    if (posts.length >= 100) { toast('Your practice space holds up to 100 conversations.'); return; }
    if (!await saveAction('post',null,{category,title,body})) return;
    setFilter('all');form.reset();bootstrap.Modal.getOrCreateInstance(el('bflNewPostModal')).hide();
    el('bflPostList').scrollIntoView({behavior:'smooth',block:'start'});toast('Conversation created.');
  });
  const replyModal = bootstrap.Modal.getOrCreateInstance(el('bflReplyModal'));
  el('bflJoinConversation').addEventListener('click', () => {
    const post = posts.find(p => p.id === featuredId);
    if (!post) { toast('The featured conversation is unavailable.'); return; }
    el('bflReplyTopic').textContent = post.title;
    el('bflReplyError').hidden = true;
    replyModal.show();
  });
  el('bflReplyModal').addEventListener('shown.bs.modal', () => el('bflReplyText').focus());
  el('bflReplyForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const text = el('bflReplyText').value.trim();
    if (text.length < 2) {
      el('bflReplyError').textContent = 'Please enter a reply of at least two characters.';
      el('bflReplyError').hidden = false;
      return;
    }
    const post = posts.find(p => p.id === featuredId);
    if (!post) return;
    if (!await saveAction('reply',post.id,{body:text})) {
      el('bflReplyError').textContent = 'Your reply could not be saved. Please try again.';
      el('bflReplyError').hidden = false;
      return;
    }
    activeFilter = 'all';
    openReplyId = featuredId;
    render();
    form.reset();
    replyModal.hide();
    toast('Reply saved.');
  });
  if (member) {
    try { await readFeed(); }
    catch { notice.textContent = 'The latest Huddle could not be loaded. Refresh to try again.'; render(); return; }
  }
  render();
  if (member) await markDisplayedFeedRead();
})();
