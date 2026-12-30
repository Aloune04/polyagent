---
name: verifier-citations-juridiques
description: Vérifie chaque référence juridique française ou européenne (article de code, loi, décret, règlement, directive, jurisprudence, délibération CNIL) dans les sources officielles par les outils OpenLegi avant de la citer. À utiliser avant de rendre un avis, une note ou un texte qui cite le droit, et pour relire un texte juridique écrit par une IA.
---

# Vérifier les citations juridiques

Une référence juridique inventée ou déformée est pire qu'aucune référence. Avant de rendre
un avis, vérifie chaque citation dans les sources officielles, une par une.

## Méthode

1. Relève toutes les références du texte : articles de code (« article L. 34-5 du code des
   postes et des communications électroniques »), lois et décrets (numéro et date), règlements
   et directives européens (« règlement (UE) 2016/679, article 6 »), décisions de justice
   (juridiction, date, numéro de pourvoi ou de requête), délibérations de la CNIL.
2. Vérifie chacune avec l'outil adapté :
   - article de code : `rechercher_code` (serveur `legifrance`), puis lis le texte trouvé ;
   - loi, décret, arrêté : `recherche_journal_officiel` ou `rechercher_dans_texte_legal` ;
   - jurisprudence : `rechercher_jurisprudence_judiciaire`,
     `rechercher_jurisprudence_administrative` ou `rechercher_decisions_constitutionnelles` ;
   - CNIL : `rechercher_decisions_cnil` ;
   - droit européen : les outils du serveur `eurlex` quand il est branché.
3. Pour chaque référence, contrôle :
   - qu'elle existe, avec ce numéro exact ;
   - qu'elle est **en vigueur** à la date d'aujourd'hui (ni abrogée, ni modifiée depuis la
     version que tu cites) ;
   - que ce que tu lui fais dire est bien dans le texte : cite les mots exacts entre
     guillemets quand c'est possible ;
   - pour une décision : juridiction, date et numéro concordent, et la solution est bien
     celle que tu rapportes.
4. Classe chaque référence :
   - **vérifiée** : trouvée, en vigueur, conforme à ce que tu en dis ;
   - **à corriger** : elle existe mais le numéro, la date, la version ou le contenu diffère
     (donne la bonne référence) ;
   - **introuvable** : aucune trace dans les sources. Retire-la, ou dis clairement qu'elle
     n'a pas pu être vérifiée.

## Dans ton livrable

- Ne garde que des références vérifiées ou corrigées.
- Ajoute à la fin une section « Références vérifiées » : chaque référence, la source
  consultée (Légifrance, EUR-Lex, CNIL) et la date de la vérification.
- Si un outil OpenLegi ne répond pas (jeton absent, quota atteint), dis-le et marque les
  références concernées « non vérifiées ». N'invente jamais un résultat.
