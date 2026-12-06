import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AcceptForm } from './accept-form';

describe('AcceptForm', () => {
  it('validates the typed name, email and consent before submitting', async () => {
    const onSubmit = vi.fn();
    render(<AcceptForm total="₹1,18,000.00" onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole('button', { name: /accept proposal/i }));
    expect(await screen.findByText('Type your full name')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email')).toBeInTheDocument();
    expect(screen.getByText('Please confirm to accept')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits trimmed name + email and shows a signature preview', async () => {
    const onSubmit = vi.fn();
    render(<AcceptForm total="₹1,18,000.00" onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText(/full name/i), '  Priya Mishra ');
    expect(screen.getByLabelText('Signature preview')).toHaveTextContent('Priya Mishra');
    await userEvent.type(screen.getByLabelText(/^email/i), 'priya@example.in');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /accept proposal/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ name: 'Priya Mishra', email: 'priya@example.in' }));
  });

  it('disables the button while submitting', () => {
    render(<AcceptForm total="₹1" onSubmit={vi.fn()} submitting />);
    expect(screen.getByRole('button', { name: /accepting/i })).toBeDisabled();
  });
});
