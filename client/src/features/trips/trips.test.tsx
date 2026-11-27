import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { TripDTO } from '@wandermatch/shared';
import { TripCard } from './TripCard';
import { TripForm, emptyTripValues, tripToValues, type TripPayload } from './TripForm';

const trip: TripDTO = {
  id: 'a'.repeat(24),
  title: 'Monsoon in Meghalaya',
  description: 'Waterfalls and root bridges',
  destination: 'Shillong',
  country: 'India',
  destinationId: null,
  imageUrl: null,
  startDate: '2031-07-10',
  endDate: '2031-07-16',
  days: 7,
  budgetMinor: 3_000_000,
  currency: 'INR',
  maxTravelers: 4,
  memberCount: 2,
  type: 'GROUP',
  status: 'OPEN',
  visibility: 'PUBLIC',
  travelStyle: 'nature-lover',
  interests: ['nature', 'trekking'],
  accommodation: 'homestay',
  creator: { id: 'b'.repeat(24), name: 'Farah', avatarUrl: null },
  createdAt: '2031-01-01T00:00:00.000Z',
  updatedAt: '2031-01-01T00:00:00.000Z',
};

function renderForm(props: Partial<Parameters<typeof TripForm>[0]> = {}) {
  const onSubmit = vi.fn<(payload: TripPayload) => void>();
  render(
    <MemoryRouter>
      <TripForm mode="create" initialValues={emptyTripValues('INR')} onSubmit={onSubmit} cancelTo="/trips" {...props} />
    </MemoryRouter>,
  );
  return { onSubmit, user: userEvent.setup() };
}

async function fillBasics(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Trip title'), 'Goa beach week');
  await user.type(screen.getByLabelText('Destination'), 'Goa');
  await user.type(screen.getByLabelText('Country'), 'India');
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2031-02-10' } });
  fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2031-02-16' } });
}

describe('TripCard', () => {
  it('shows the key facts with a currency code and links to the trip', () => {
    render(
      <MemoryRouter>
        <TripCard trip={trip} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Monsoon in Meghalaya' })).toBeInTheDocument();
    expect(screen.getByText('Shillong, India')).toBeInTheDocument();
    expect(screen.getByText(/10 – 16 Jul 2031 · 7 days/)).toBeInTheDocument();
    expect(screen.getByText('2 of 4 travellers')).toBeInTheDocument();
    expect(screen.getByText('INR 30,000')).toBeInTheDocument();
    expect(screen.getByText('Group')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', `/trips/${trip.id}`);
    // No photo → a labelled fallback is rendered instead of a broken image.
    expect(screen.getByRole('img', { name: 'Shillong, India' })).toBeInTheDocument();
    // Without a signed-in viewer there is no save control.
    expect(screen.queryByRole('button', { name: /save/i })).not.toBeInTheDocument();
  });

  it('shows the status for members', () => {
    render(
      <MemoryRouter>
        <TripCard trip={{ ...trip, status: 'DRAFT', myMembershipStatus: 'ACTIVE', myRole: 'OWNER' }} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Draft')).toBeInTheDocument();
  });
});

describe('TripForm', () => {
  it('shows validation messages and does not submit an empty form', async () => {
    const { onSubmit, user } = renderForm();
    await user.click(screen.getByRole('button', { name: 'Create trip' }));
    expect(await screen.findByText('Give your trip a title of at least 3 characters')).toBeInTheDocument();
    expect(screen.getByText('Destination is required')).toBeInTheDocument();
    expect(screen.getByText('Country is required')).toBeInTheDocument();
    expect(screen.getByText('Choose a start date')).toBeInTheDocument();
    expect(screen.getByLabelText('Trip title')).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects an end date before the start date and a non-numeric budget', async () => {
    const { onSubmit, user } = renderForm();
    await fillBasics(user);
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2031-02-01' } });
    await user.type(screen.getByLabelText(/Budget per person/), 'lots');
    await user.click(screen.getByRole('button', { name: 'Create trip' }));
    expect(await screen.findByText('End date cannot be before the start date')).toBeInTheDocument();
    expect(screen.getByText(/Enter the budget as a number/)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits a solo trip with the budget converted to integer minor units', async () => {
    const { onSubmit, user } = renderForm();
    await fillBasics(user);
    await user.type(screen.getByLabelText(/Budget per person/), '25,000.50');
    await user.click(screen.getByRole('button', { name: 'Beaches' }));
    await user.click(screen.getByRole('button', { name: 'Create trip' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0]).toEqual({
      title: 'Goa beach week',
      description: '',
      destination: 'Goa',
      country: 'India',
      startDate: '2031-02-10',
      endDate: '2031-02-16',
      budgetMinor: 2_500_050,
      currency: 'INR',
      maxTravelers: 1,
      travelStyle: null,
      interests: ['beaches'],
      accommodation: null,
      visibility: 'PRIVATE',
      type: 'SOLO',
      status: 'OPEN',
    });
  });

  it('enforces the group size rule and sends the chosen group size', async () => {
    const { onSubmit, user } = renderForm();
    await fillBasics(user);
    await user.click(screen.getByRole('radio', { name: /Group/ }));
    const size = screen.getByLabelText(/Maximum travellers/);
    await user.clear(size);
    await user.type(size, '1');
    await user.click(screen.getByRole('button', { name: 'Create trip' }));
    expect(await screen.findByText(/Group trips need between 2 and 20 travellers/)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    await user.clear(size);
    await user.type(size, '6');
    await user.click(screen.getByRole('button', { name: 'Create trip' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ type: 'GROUP', maxTravelers: 6, budgetMinor: null });
  });

  it('keeps a picked destination id only while the place is unchanged', async () => {
    const prefill = { destinationId: 'c'.repeat(24), destination: 'Goa', country: 'India' };
    const { onSubmit, user } = renderForm({
      prefill,
      initialValues: {
        ...emptyTripValues('INR'),
        title: 'Trip to Goa',
        destination: 'Goa',
        country: 'India',
        startDate: '2031-02-10',
        endDate: '2031-02-12',
      },
    });
    await user.click(screen.getByRole('button', { name: 'Create trip' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0].destinationId).toBe(prefill.destinationId);
    await user.clear(screen.getByLabelText('Destination'));
    await user.type(screen.getByLabelText('Destination'), 'Gokarna');
    await user.click(screen.getByRole('button', { name: 'Create trip' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    expect(onSubmit.mock.calls[1]![0].destinationId).toBeUndefined();
  });

  it('sends Unknown Duo trips to the matching request flow instead of creating a trip', async () => {
    const { onSubmit, user } = renderForm();
    await user.click(screen.getByRole('radio', { name: /Unknown Duo/ }));
    expect(screen.getByRole('link', { name: /Start an Unknown Duo request/ })).toHaveAttribute(
      'href',
      '/unknown-duo/create',
    );
    expect(screen.queryByRole('button', { name: 'Create trip' })).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('prefills edit mode from the trip, omits type/status and shows server errors', async () => {
    const { onSubmit, user } = renderForm({
      mode: 'edit',
      initialValues: tripToValues(trip),
      serverError:
        'This trip has an active Unknown Duo request. Cancel the request before changing its destination or dates.',
    });
    expect(screen.getByLabelText('Trip title')).toHaveValue('Monsoon in Meghalaya');
    expect(screen.getByLabelText(/Budget per person/)).toHaveValue('30000');
    expect(screen.getByRole('alert')).toHaveTextContent(/active Unknown Duo request/);
    expect(screen.queryByRole('radio', { name: /Solo/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const payload = onSubmit.mock.calls[0]![0];
    expect(payload).toMatchObject({
      budgetMinor: 3_000_000,
      maxTravelers: 4,
      visibility: 'PUBLIC',
      travelStyle: 'nature-lover',
      accommodation: 'homestay',
    });
    expect(payload.type).toBeUndefined();
    expect(payload.status).toBeUndefined();
  });

  it('disables the submit button while saving', () => {
    renderForm({ submitting: true });
    expect(screen.getByRole('button', { name: 'Create trip' })).toBeDisabled();
  });
});
