import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SearchResponse } from '@logisaar/shared-types';
import { CommandPalette } from './command-palette';

const response: SearchResponse = {
  q: 'care',
  total: 3,
  groups: [
    { type: 'client', label: 'Clients', items: [{ id: 'c1', type: 'client', title: 'CarePlus Hospital', subtitle: 'active', url: '/clients/c1' }] },
    {
      type: 'project',
      label: 'Projects',
      items: [
        { id: 'p1', type: 'project', title: 'CarePlus Website', subtitle: 'CarePlus', url: '/projects/p1' },
        { id: 'p2', type: 'project', title: 'CarePlus SEO', subtitle: 'CarePlus', url: '/projects/p2' },
      ],
    },
  ],
};

const searchSpy = vi.fn();
vi.mock('@/features/search/api', () => ({
  SEARCH_MIN_LENGTH: 2,
  useGlobalSearch: (q: string) => {
    searchSpy(q);
    return { data: q.includes('care') ? response : undefined, isFetching: false };
  },
}));
// No debounce in tests.
vi.mock('@/lib/hooks', () => ({ useDebounce: <T,>(v: T) => v }));
// Staff user without any page permissions: only permission-free pages (Dashboard) remain.
vi.mock('@/lib/permissions', () => ({ useCan: () => () => false }));

function Location() {
  return <div data-testid="location">{useLocation().pathname}</div>;
}

function renderPalette() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <CommandPalette />
      <Routes>
        <Route path="*" element={<Location />} />
      </Routes>
    </MemoryRouter>,
  );
}

const selected = () => document.querySelector('[cmdk-item][data-selected="true"]')?.getAttribute('data-value');

describe('CommandPalette', () => {
  beforeEach(() => searchSpy.mockClear());

  it('opens on Ctrl+K and Cmd+K (toggle) from anywhere', async () => {
    renderPalette();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => void fireEvent.keyDown(document, { key: 'k', ctrlKey: true }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    act(() => void fireEvent.keyDown(document, { key: 'k', metaKey: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders ONE backend search grouped by entity, and navigates with arrows / PageDown / Enter', async () => {
    const user = userEvent.setup();
    renderPalette();
    await user.click(screen.getByRole('button', { name: 'Open search' }));
    const input = screen.getByRole('combobox');
    await user.type(input, 'care');
    expect(searchSpy).toHaveBeenLastCalledWith('care');

    expect(screen.getByText('Clients')).toBeInTheDocument();
    expect(screen.getByText('Projects')).toBeInTheDocument();
    expect(screen.getByText('CarePlus Hospital')).toBeInTheDocument();
    expect(selected()).toBe('client:c1');

    await user.keyboard('{ArrowDown}');
    expect(selected()).toBe('project:p1');
    await user.keyboard('{ArrowUp}{ArrowUp}'); // wraps to the last item
    expect(selected()).toBe('project:p2');
    await user.keyboard('{PageDown}'); // next group wraps to clients
    expect(selected()).toBe('client:c1');
    await user.keyboard('{PageDown}{ArrowDown}');
    expect(selected()).toBe('project:p2');

    await user.keyboard('{Enter}');
    expect(screen.getByTestId('location')).toHaveTextContent('/projects/p2');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows matching pages before records, a hint for short queries and an empty state', async () => {
    const user = userEvent.setup();
    renderPalette();
    await user.click(screen.getByRole('button', { name: 'Open search' }));
    const input = screen.getByRole('combobox');
    await user.type(input, 'd');
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.queryByText('Clients')).not.toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'x');
    expect(screen.getByText('Type at least 2 characters to search records.')).toBeInTheDocument();
    await user.type(input, 'q');
    expect(screen.getByText('No results found.')).toBeInTheDocument();
  });
});
