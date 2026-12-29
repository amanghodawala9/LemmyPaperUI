import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { Session } from './core/session';
import { cleanHost } from './core/util';

const home = () => inject(Router).createUrlTree(['/', inject(Session).home()]);

/** The first part of every address names the instance, so shared links always open the right one. */
const enterInstance: CanActivateFn = (route) => {
  const session = inject(Session);
  const host = cleanHost(route.paramMap.get('host') ?? '');
  const { lockInstance, defaultInstance } = session.config();
  if (!host || (lockInstance && host !== cleanHost(defaultInstance))) return home();
  session.enter(host);
  return true;
};

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [home], children: [] },
  {
    path: ':host',
    canActivate: [enterInstance],
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./pages/feed').then((m) => m.FeedPage) },
      { path: 'c/:name', loadComponent: () => import('./pages/feed').then((m) => m.FeedPage) },
      { path: 'c/:name/edit', loadComponent: () => import('./pages/community-edit').then((m) => m.CommunityEditPage) },
      { path: 'new-community', loadComponent: () => import('./pages/community-edit').then((m) => m.CommunityEditPage) },
      { path: 'post/:id/edit', loadComponent: () => import('./pages/submit').then((m) => m.SubmitPage) },
      { path: 'post/:id', loadComponent: () => import('./pages/post').then((m) => m.PostPage) },
      { path: 'comment/:id', loadComponent: () => import('./pages/post').then((m) => m.CommentRedirect) },
      { path: 'u/:name', loadComponent: () => import('./pages/person').then((m) => m.PersonPage) },
      { path: 'communities', loadComponent: () => import('./pages/communities').then((m) => m.CommunitiesPage) },
      { path: 'search', loadComponent: () => import('./pages/search').then((m) => m.SearchPage) },
      { path: 'inbox', loadComponent: () => import('./pages/inbox').then((m) => m.InboxPage) },
      { path: 'login', loadComponent: () => import('./pages/login').then((m) => m.LoginPage) },
      { path: 'signup', loadComponent: () => import('./pages/signup').then((m) => m.SignupPage) },
      { path: 'modlog', loadComponent: () => import('./pages/modlog').then((m) => m.ModlogPage) },
      { path: 'reports', loadComponent: () => import('./pages/reports').then((m) => m.ReportsPage) },
      { path: 'submit', loadComponent: () => import('./pages/submit').then((m) => m.SubmitPage) },
      { path: 'settings', loadComponent: () => import('./pages/settings').then((m) => m.SettingsPage) },
      { path: '**', loadComponent: () => import('./pages/missing').then((m) => m.MissingPage) },
    ],
  },
];
