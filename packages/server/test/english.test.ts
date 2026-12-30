import { describe, expect, it } from 'vitest';
import { afterWakeWord, translator } from '@multi-ide/shared';
import { fromEnglish } from '../src/voice-english.js';
import messages from '../../client/src/i18n/en-serveur/messages.js';
import roles from '../../client/src/i18n/en-serveur/roles.js';

describe('the texts of the server in English (ADR-0086)', () => {
  const english = translator({ ...messages, ...roles });

  it.each([
    ['Chef de projet', 'Project lead'],
    [
      'Rien à fusionner : aucun commit de plus que main',
      'Nothing to merge: no commit ahead of main',
    ],
    // A value that is itself a text is translated too.
    [
      'Modèle à valider : opus pour Dina (budget du jour dépassé).',
      'Model to approve: opus for Dina (budget of the day exceeded).',
    ],
    ['2 critères d’acceptation à cocher d’abord', '2 acceptance criteria to tick first'],
    // The words of the person or of a file stay as they are.
    ['Message gardé : corrige la page', 'Message kept: corrige la page'],
    ['src/App.tsx(3,1): error TS2322', 'src/App.tsx(3,1): error TS2322'],
  ])('« %s »', (french, expected) => expect(english(french)).toBe(expected));
});

describe('the spoken commands in English (ADR-0086)', () => {
  it.each([
    ['Where is agent two?', 'où en est agent 2'],
    ["What's the status?", 'fais le point'],
    ['How are things going?', 'fais le point'],
    ['Merge agent 1', 'fusionne agent 1'],
    ['Push to GitHub, please.', 'pousse'],
    ['Discard the changes of agent 2', 'annule les modifications de agent 2'],
    ['Delete the tester', 'supprime testeur'],
    [
      'Create an agent with Claude to add a contact page',
      'crée un agent avec Claude pour add a contact page',
    ],
    ['Open the App file', 'ouvre le fichier App'],
    ['Show me the App node', 'montre-moi App'],
    ['Tell the project lead: add a contact page', 'dis à chef de projet : add a contact page'],
    ['Ask the tester to run the tests', 'dis à testeur : run the tests'],
    ['Command: merge Dina', 'commande : fusionne Dina'],
    ['Yes, go ahead', 'oui'],
    ['No', 'non'],
    ['Cancel', 'non'],
    // Anything else goes to the directeur as it was said.
    ['I would like a darker home page', 'I would like a darker home page'],
  ])('« %s »', (said, french) => expect(fromEnglish(said)).toBe(french));

  it('wakes up in English too', () => {
    expect(afterWakeWord('Hey Polyagent, where is agent one?')).toBe('where is agent one?');
    expect(afterWakeWord('Say Polyagent')).toBe('');
  });
});
